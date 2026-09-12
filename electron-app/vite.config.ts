import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

const originOf = (url?: string): string => {
  if (!url) return ''
  try { return new URL(url).origin } catch { return '' }
}

// Merge env-specific origins (local backend override, custom R2 domain) into the
// CSP declared in index.html. Electron enforces that policy, so anything the app
// talks to at runtime must be listed or it fails with ERR_BLOCKED_BY_CSP.
function injectCspOrigins(html: string, extra: Record<string, string[]>): string {
  return html.replace(
    /(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/,
    (match: string, open: string, csp: string, close: string) => {
      const directives = new Map<string, string[]>()
      for (const part of csp.split(';')) {
        const tokens = part.trim().split(/\s+/).filter(Boolean)
        if (tokens.length) directives.set(tokens[0], tokens.slice(1))
      }
      for (const [name, values] of Object.entries(extra)) {
        const current = directives.get(name) ?? []
        for (const value of values) {
          if (value && !current.includes(value)) current.push(value)
        }
        directives.set(name, current)
      }
      const merged = [...directives]
        .map(([name, values]) => [name, ...values].join(' '))
        .join('; ')
      return `${open}${merged}${close}`
    },
  )
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname, '../'), 'EXPO_PUBLIC_')

  const define: Record<string, string> = {}
  for (const [key, val] of Object.entries(env)) {
    define[`process.env.${key}`] = JSON.stringify(val)
  }

  const backendOrigin = originOf(env.EXPO_PUBLIC_BACKEND_URL || 'https://api.semestra.co.ke')
  const r2Origin = originOf(env.EXPO_PUBLIC_R2_PUBLIC_URL)
  const cspExtra: Record<string, string[]> = {
    'connect-src': [backendOrigin, r2Origin].filter(Boolean),
    'frame-src': [r2Origin].filter(Boolean),
    'img-src': [r2Origin].filter(Boolean),
    'media-src': [r2Origin].filter(Boolean),
  }

  return {
    // Electron loads via file:// — absolute "/assets/..." paths would 404,
    // so emit relative asset URLs.
    base: './',
    plugins: [
      {
        name: 'semestra-html',
        transformIndexHtml(html) {
          return injectCspOrigins(
            html.replace(/\s+crossorigin(=?"[^"]*")?/g, ''),
            cspExtra,
          )
        },
      },
      react(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '../'),
        '@react-native-async-storage/async-storage': path.resolve(__dirname, 'src/services/shims/async-storage.ts'),
        'react-native': path.resolve(__dirname, 'src/services/shims/react-native.ts'),
        'expo-linking': path.resolve(__dirname, 'src/services/shims/expo-linking.ts'),
        'expo-notifications': path.resolve(__dirname, 'src/services/shims/expo-notifications.ts'),
        'expo-constants': path.resolve(__dirname, 'src/services/shims/expo-constants.ts'),
        'expo-device': path.resolve(__dirname, 'src/services/shims/expo-device.ts'),
        'expo-document-picker': path.resolve(__dirname, 'src/services/shims/expo-document-picker.ts'),
        'expo-image-picker': path.resolve(__dirname, 'src/services/shims/expo-image-picker.ts'),
      },
    },
    define,
    build: {
      outDir: 'dist',
      crossorigin: false,
    },
    server: {
      port: 5173,
      hmr: true,
    },
  }
})
