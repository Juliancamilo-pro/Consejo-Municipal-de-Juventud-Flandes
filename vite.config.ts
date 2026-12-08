import fs from 'fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkgJson = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8')
) as { version?: string };
const APP_VERSION = pkgJson.version || '1.5.0';
const BUILD_ID = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || APP_VERSION;

function disableViteClientWsPlugin(): Plugin {
  let isWsDisabled = false;
  return {
    name: 'disable-vite-client-ws',
    apply: 'serve',
    enforce: 'post',
    configResolved(config) {
      isWsDisabled = config.server.ws === false || config.server.hmr === false;
    },
    transform(code, id) {
      if (!isWsDisabled) return null;
      if (id.includes('vite/dist/client/client.mjs') || id.endsWith('/@vite/client')) {
        return code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* WebSocket HMR disabled */'
          )
          .replace(
            /else\s+throw\s+new\s+SendBeforeConnectError\((['"])send was called before connect\1\);/g,
            'else return;'
          )
          .replace(
            /else\s+throw\s+new\s+SendBeforeConnectError\((['"])invoke was called before connect\1\);/g,
            'else return;'
          );
      }
      if (id.includes('pwa-entry-point-loaded')) {
        return code.replace(
          /import\.meta\.hot\.send\([^)]*\);?/g,
          '/* HMR disabled: PWA SW se registra mediante virtual:pwa-register/react */'
        );
      }
      return null;
    },
  };
}

export default defineConfig(() => {
  const enableHmr = process.env.ENABLE_HMR === 'true';
  return {
    define: {
      __APP_VERSION__: JSON.stringify(APP_VERSION),
      __BUILD_ID__: JSON.stringify(BUILD_ID),
    },
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    plugins: [
      disableViteClientWsPlugin(),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'offline.html',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'CMJ Flandes — Consejo Municipal de Juventudes',
          short_name: 'CMJ Flandes',
          description:
            'Portal oficial del Consejo Municipal de Juventudes de Flandes, Tolima. Comisiones, actas, asistencia, votaciones y participación juvenil.',
          theme_color: '#047857',
          background_color: '#ffffff',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          lang: 'es-CO',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/assets\//, /\/[^/?]+\.[^/]+$/],
          runtimeCaching: [
            {
              urlPattern: /^\/api\/(?:version|auth\/.*|private\/.*|citizen\/.*|chat\/.*|security\/.*|users\/.*|audit.*|notifications.*)$/,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^\/api\/themes$/,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'cmj-themes-cache',
                expiration: {
                  maxEntries: 4,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^\/api\/public\/state$/,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'cmj-public-state-cache',
                expiration: {
                  maxEntries: 6,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^\/api\/public\/citizen-config$/,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'cmj-citizen-config-cache',
                expiration: {
                  maxEntries: 4,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^\/api\/public\/councilors\/.*/,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'cmj-public-profiles-cache',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\.(?:png|jpg|jpeg|webp|svg|ico)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'cmj-images-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: enableHmr,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/node_modules/xlsx/')) {
              return 'xlsx-vendor';
            }
            if (id.includes('/node_modules/exceljs/')) {
              return 'exceljs-vendor';
            }
            if (id.includes('/node_modules/docx/')) {
              return 'docx-vendor';
            }
            if (id.includes('/node_modules/heic2any/')) {
              return 'heic-vendor';
            }
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/') ||
              id.includes('/node_modules/motion/') ||
              id.includes('/node_modules/framer-motion/')
            ) {
              return 'react-vendor';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      hmr: enableHmr,
      ws: enableHmr ? undefined : false,
      watch: enableHmr ? {} : null,
    },
  };
});
