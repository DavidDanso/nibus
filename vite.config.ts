import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {
  buildServiceWorkerSource,
  selectPrecacheAssetUrls,
} from './src/utils/sw-builder.ts';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

function nimbusOfflineServiceWorkerPlugin(): Plugin {
  return {
    name: 'nimbus-offline-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const emittedAssetPaths = Object.keys(bundle)
        .filter((fileName) => fileName.startsWith('assets/'))
        .map((fileName) => `/${fileName}`);
      const precacheUrls = selectPrecacheAssetUrls(emittedAssetPaths);
      const { source } = buildServiceWorkerSource(precacheUrls);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source,
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), nimbusOfflineServiceWorkerPlugin()],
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
