// ═══════════════════════════════════════════════════════════════════════════
// Semestra Desktop — Preload Script
// Exposes safe IPC bridge to renderer via window.semastra namespace
// Pattern: personal-AI (CJS, contextBridge, invoke pattern)
// ═══════════════════════════════════════════════════════════════════════════

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("semastra", {
  // ── Window Controls ──────────────────────────────────────────────────
  minimize: () => ipcRenderer.invoke("minimize"),
  maximize: () => ipcRenderer.invoke("maximize"),
  close: () => ipcRenderer.invoke("close"),
  alwaysOnTop: (val) => ipcRenderer.invoke("always-on-top", val),

  // ── File Dialog ──────────────────────────────────────────────────────
  openFileDialog: () => ipcRenderer.invoke("dialog:openFile"),

  // ── Notifications ────────────────────────────────────────────────────
  showNotification: (title, body) => ipcRenderer.invoke("notification:show", { title, body }),

  // ── Event Listeners ──────────────────────────────────────────────────
  onDeepLink: (callback) => ipcRenderer.on("deep-link", (_event, url) => callback(url)),

  // ── Platform Info ────────────────────────────────────────────────────
  platform: process.platform,
  isElectron: true,
});
