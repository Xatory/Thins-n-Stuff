import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // PWA: service worker кэширует оболочку приложения (запуск без сервера) и фото.
    // Работает только в production-сборке и только по HTTPS (или localhost) —
    // проверять через npm run build + npm start. Регистрируем сами (shared/sync/registerSw.ts)
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      // apple-touch-icon в манифест не входит, но нужен приложению с экрана «Домой»
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'Things & Stuff',
        short_name: 'Things & Stuff',
        description: 'Учёт домашних вещей и мест их хранения',
        lang: 'ru',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f5f5f8',
        theme_color: '#733690',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // навигация офлайн отдаётся из кэша; API, фото и ca.crt — не HTML, идут мимо.
        // иконки манифеста и сам манифест попадают в кэш автоматически, остальное — по маске
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/photos\//, /^\/ca\.crt$/],
        globPatterns: ['**/*.{js,css,html,svg}'],
        runtimeCaching: [
          {
            // имена фото — uuid, содержимое не меняется: кэшируем навсегда
            urlPattern: ({ url }) => url.pathname.startsWith('/photos/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'photos',
              expiration: { maxEntries: 2000, maxAgeSeconds: 365 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  server: {
    host: true,
    proxy: {
      '/api': 'http://localhost:3000',
      '/photos': 'http://localhost:3000',
    },
  },
})
