import { describe, expect, it } from 'vitest';
import {
  STATIC_SHELL_URLS,
  buildServiceWorkerSource,
  computeManifestHash,
  selectPrecacheAssetUrls,
} from '../sw-builder';

describe('utils/sw-builder — offline Service Worker precache manifest', () => {
  it('selects all JS/CSS chunks and Latin woff2 fonts while skipping legacy woff and non-latin subsets', () => {
    const selected = selectPrecacheAssetUrls([
      '/assets/index-abc123.js',
      '/assets/MoneyPage-def456.js',
      '/assets/index-ghi789.css',
      '/assets/manrope-latin-400-normal-111.woff2',
      '/assets/jetbrains-mono-latin-600-normal-222.woff2',
      '/assets/manrope-latin-400-normal-111.woff',
      '/assets/manrope-cyrillic-400-normal-333.woff2',
      '/assets/some-map.js.map',
    ]);

    for (const coreUrl of STATIC_SHELL_URLS) {
      expect(selected).toContain(coreUrl);
    }
    expect(selected).toContain('/assets/index-abc123.js');
    expect(selected).toContain('/assets/MoneyPage-def456.js');
    expect(selected).toContain('/assets/index-ghi789.css');
    expect(selected).toContain('/assets/manrope-latin-400-normal-111.woff2');
    expect(selected).toContain('/assets/jetbrains-mono-latin-600-normal-222.woff2');

    // Excludes legacy .woff, non-latin subsets, and source maps from eager install precache
    expect(selected).not.toContain('/assets/manrope-latin-400-normal-111.woff');
    expect(selected).not.toContain('/assets/manrope-cyrillic-400-normal-333.woff2');
    expect(selected).not.toContain('/assets/some-map.js.map');
  });

  it('produces a deterministic versioned cache name and valid offline SW script', () => {
    const urls = selectPrecacheAssetUrls(['/assets/index-1.js', '/assets/index-1.css']);
    const first = buildServiceWorkerSource(urls);
    const second = buildServiceWorkerSource([...urls].reverse());

    expect(first.cacheName).toBe(second.cacheName);
    expect(first.cacheName).toMatch(/^nimbus-offline-[0-9a-f]{8}$/);
    expect(first.source).toContain("self.addEventListener('install'");
    expect(first.source).toContain("self.addEventListener('activate'");
    expect(first.source).toContain("self.addEventListener('fetch'");
    expect(first.source).toContain('/manifest.webmanifest');
    expect(first.source).toContain('/assets/index-1.js');

    // Hash changes when a chunk hash changes
    const changed = computeManifestHash(
      selectPrecacheAssetUrls(['/assets/index-2.js', '/assets/index-1.css'])
    );
    expect(changed).not.toBe(computeManifestHash(urls));
  });
});
