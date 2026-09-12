// ═══════════════════════════════════════════════════════════════════════════
// Semestra Desktop — Electron Main Process
// Pattern: personal-AI (ESM, single file, zero build for Electron)
// ═══════════════════════════════════════════════════════════════════════════

import pkg from "electron";
const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, dialog, Notification, shell } = pkg;
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = !app.isPackaged;
let mainWindow = null;
let tray = null;
let isQuitting = false;

// ── .env loader ─────────────────────────────────────────────────────────

function loadEnv() {
  // Load from parent dir (Semestra root)
  const envPath = path.join(__dirname, "..", ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

// ── Window ─────────────────────────────────────────────────────────────

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    transparent: false,
    resizable: true,
    backgroundColor: "#000000",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, "preload.js"),
      webSecurity: true,
    },
    show: false,
  });

  // Load the built React app
  const indexPath = path.join(__dirname, "dist", "index.html");
  mainWindow.loadFile(indexPath);

  // Open external http(s) links (Explore courses, terms, privacy, OAuth) in the
  // system browser instead of navigating the app window away from file://.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith("file://")) return;
    event.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  // Minimize to tray instead of closing
  mainWindow.on("close", (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  // DevTools only when explicitly requested — auto-opening it spams harmless
  // "Autofill.enable wasn't found" protocol noise from the devtools frontend.
  // Enable with: SEMESTRA_DEVTOOLS=1 pnpm start
  if (process.env.SEMESTRA_DEVTOOLS === "1") {
    mainWindow.webContents.openDevTools({ mode: "detach" });
  }
}

// ── Tray ───────────────────────────────────────────────────────────────

function createTray() {
  // Inline base64 icon (1x1 green pixel — replace with real icon later)
  const iconBuffer = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAPElEQVQ4T2NkYGD4z0ABYBzVMKoBogOoqhsYRsUMowaAmoZRA0ANUw2AmoZp1ABQA6ANMwAL+gADJQsAAMqDCxE5qEBIAAAAAElFTkSuQmCC",
    "base64"
  );

  tray = new Tray(nativeImage.createFromBuffer(iconBuffer));
  tray.setToolTip("Semestra");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open Semestra", click: () => mainWindow?.show() },
      { label: "Hide", click: () => mainWindow?.hide() },
      { type: "separator" },
      { label: "Quit", click: () => { isQuitting = true; app.quit(); } },
    ])
  );

  tray.on("double-click", () => mainWindow?.show());
  tray.displayBalloon({ title: "Semestra Online", content: "Your study platform is running." });
}

// ═══════════════════════════════════════════════════════════════════════════
// IPC HANDLERS
// ═══════════════════════════════════════════════════════════════════════════

function registerIPC() {
  // ── Window Controls ──────────────────────────────────────────────────
  ipcMain.handle("minimize", () => mainWindow?.minimize());
  ipcMain.handle("maximize", () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize();
    else mainWindow?.maximize();
  });
  ipcMain.handle("close", () => mainWindow?.hide());
  ipcMain.handle("always-on-top", (event, val) => {
    mainWindow?.setAlwaysOnTop(val);
    return val;
  });

  // ── File Dialog ──────────────────────────────────────────────────────
  ipcMain.handle("dialog:openFile", async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openFile", "multiSelections"],
      filters: [
        { name: "Documents", extensions: ["pdf", "doc", "docx", "ppt", "pptx", "txt", "png", "jpg", "jpeg", "gif", "webp", "zip"] },
      ],
    });
    return result.canceled ? null : result.filePaths;
  });

  // ── Notifications ────────────────────────────────────────────────────
  ipcMain.handle("notification:show", (_event, { title, body }) => {
    new Notification({ title, body }).show();
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// DEEP LINKING
// ═══════════════════════════════════════════════════════════════════════════

// In dev (`electron .`), Windows registers plain electron.exe as the protocol
// handler — so an OAuth callback like semestra://callback#access_token=... gets
// passed as the "app path" and Electron errors out. Include the real app entry
// so the URL arrives as a normal argv arg instead.
if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient("semestra", process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient("semestra");
}

// Handle deep links (macOS/Linux)
app.on("open-url", (_event, url) => {
  mainWindow?.show();
  mainWindow?.webContents.send("deep-link", url);
});

// Handle deep links (Windows — second instance)
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, commandLine) => {
    const url = commandLine.find((arg) => arg.startsWith("semestra://"));
    if (url) {
      mainWindow?.show();
      mainWindow?.webContents.send("deep-link", url);
    }
  });
}

// ── App Lifecycle ───────────────────────────────────────────────────────

app.whenReady().then(() => {
  loadEnv();
  registerIPC();
  createMainWindow();
  createTray();

  // Cold start via deep link: forward any semestra:// URL to the renderer once loaded.
  const coldUrl = process.argv.find((arg) => arg.startsWith("semestra://"));
  if (coldUrl) {
    mainWindow?.webContents.once("did-finish-load", () => {
      mainWindow?.webContents.send("deep-link", coldUrl);
    });
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (mainWindow) {
    mainWindow.show();
  } else {
    createMainWindow();
  }
});

app.on("before-quit", () => {
  isQuitting = true;
});
