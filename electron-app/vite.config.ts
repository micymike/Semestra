import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron'
import renderer from 'vite-plugin-electron-renderer'
import path from 'path'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname, '../'), 'EXPO_PUBLIC_')

  const define: Record<string, string> = {}
  for (const [key, val] of Object.entries(env)) {
    define[`process.env.${key}`] = JSON.stringify(val)
  }

  return {
    plugins: [
      {
      name: 'remove-crossorigin',
      transformIndexHtml(html) {
        return html.replace(/\s+crossorigin(=?"[^"]*")?/g, '')
      },
    },
    react(),
      electron([
        {
          entry: 'electron/main.ts',
          onstart(args) {
            if (mode === 'development') {
              args.startup()
            }
          },
          vite: {
            build: {
              outDir: 'dist-electron',
              rollupOptions: {
                external: ['electron'],
              },
            },
          },
        },
        {
          entry: 'electron/preload.ts',
          onstart(args) {
            args.reload()
          },
          vite: {
            build: {
              outDir: 'dist-electron',
            },
          },
        },
      ]),
      renderer(),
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
