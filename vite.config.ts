import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' https://*.lambda-url.eu-west-1.on.aws; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'generateSW',
      registerType: 'prompt',
      // Registered manually after first load on idle in src/utils/offline.ts
      injectRegister: false,
      // Use the committed public/manifest.webmanifest directly
      manifest: false,
      devOptions: {
        enabled: false,
      },
      workbox: {
        // Precache all built app chunks, CSS, HTML, icons, manifest, and modern Latin/Latin-ext woff2 fonts.
        // Skip legacy .woff and unused non-Latin font subsets to keep phone PWA install lean and fast.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,webmanifest}'],
        globIgnores: ['**/assets/*-{cyrillic,cyrillic-ext,greek,vietnamese}-*'],
        navigateFallback: '/index.html',
        // Never rewrite requests that have a file extension (keeps missing assets true 404s)
        navigateFallbackDenylist: [/\/[^/?]+\.[^/]+$/],
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: false,
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
    headers: SECURITY_HEADERS,
  },
  build: {
    // Never inline small font subsets as data: URIs so strict `font-src 'self'` CSP stays intact
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/gsap/') ||
            id.includes('node_modules/@gsap/')
          ) {
            return 'vendor-gsap';
          }
          if (id.includes('node_modules/canvas-confetti/')) {
            return 'vendor-confetti';
          }
          if (
            id.includes('node_modules/framer-motion/') ||
            id.includes('node_modules/motion-')
          ) {
            return 'vendor-motion';
          }
          if (id.includes('node_modules/dexie')) {
            return 'vendor-dexie';
          }
          return undefined;
        },
      },
    },
  },
});
