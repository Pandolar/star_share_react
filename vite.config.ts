import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, 'src/assets');

function normalizeOrigin(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, '');
  if (cleaned && !/^https?:\/\/[^/]+$/.test(cleaned)) {
    throw new Error('ASSET_CDN_URL 必须是 http(s)://host[:port] 的裸 origin');
  }
  return cleaned;
}

/**
 * Emits a CRA-compatible `build/asset-manifest.json` so `scripts/render-home.cjs`
 * and `deploy-star-share.sh` can resolve bundled assets under `starstatic/*`
 * with the exact same URLs (including `ASSET_CDN_URL` when configured).
 *
 * Uses `enforce: 'post'` + `writeBundle` and verifies each emitted file exists
 * on disk so empty CSS-only JS chunks pruned by Vite/Rolldown never leak into
 * `asset-manifest.json`.
 */
function emitAssetManifestPlugin(publicPrefix: string): Plugin {
  return {
    name: 'star-asset-manifest',
    apply: 'build',
    enforce: 'post',
    writeBundle(outputOptions, bundle) {
      const outDir = outputOptions.dir
        ? path.resolve(outputOptions.dir)
        : path.resolve(__dirname, 'build');
      const files: Record<string, string> = {};
      const entrypoints: string[] = [];
      const prefix = publicPrefix.endsWith('/') ? publicPrefix : `${publicPrefix}/`;

      for (const item of Object.values(bundle)) {
        const diskPath = path.join(outDir, item.fileName);
        if (!fs.existsSync(diskPath) || !fs.statSync(diskPath).isFile()) {
          continue;
        }

        const url = `${prefix}${item.fileName}`;
        files[item.fileName] = url;

        if (item.type === 'chunk') {
          if (item.isEntry) {
            files[`${item.name}.js`] = url;
            entrypoints.push(item.fileName);
          }
          continue;
        }

        // Asset: map both emitted filename and original `starstatic/media/<basename>`
        if (item.fileName.startsWith('starstatic/media/')) {
          const origNames = new Set<string>();
          if (Array.isArray(item.names)) {
            for (const n of item.names) {
              if (n) origNames.add(path.basename(n));
            }
          }
          if (Array.isArray(item.originalFileNames)) {
            for (const orig of item.originalFileNames) {
              if (orig) origNames.add(path.basename(orig));
            }
          }
          for (const base of origNames) {
            files[`starstatic/media/${base}`] = url;
          }
        }
      }

      // Ensure every image directly inside src/assets and src/assets/home is present
      // even if referenced indirectly (fallback safety check only).
      for (const folder of ['', 'home']) {
        const dir = path.join(assetsDir, folder);
        if (!fs.existsSync(dir)) continue;
        for (const name of fs.readdirSync(dir)) {
          if (!/\.(svg|png|jpe?g)$/i.test(name)) continue;
          const key = `starstatic/media/${name}`;
          if (!files[key]) {
            const matched = Object.keys(bundle).find(
              (f) =>
                f.startsWith(`starstatic/media/${path.parse(name).name}`) &&
                f.endsWith(path.extname(name)) &&
                fs.existsSync(path.join(outDir, f)),
            );
            if (matched) {
              files[key] = `${prefix}${matched}`;
            }
          }
        }
      }

      fs.writeFileSync(
        path.join(outDir, 'asset-manifest.json'),
        JSON.stringify({ files, entrypoints }, null, 2),
        'utf-8',
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const isProd = mode === 'production';

  const assetCdn = normalizeOrigin(process.env.ASSET_CDN_URL || env.ASSET_CDN_URL || '');
  const base = isProd && assetCdn ? `${assetCdn}/` : '/';

  const proxyTarget = (
    process.env.REACT_APP_PROXY_TARGET ||
    process.env.VITE_PROXY_TARGET ||
    env.REACT_APP_PROXY_TARGET ||
    env.VITE_PROXY_TARGET ||
    'http://localhost:18188'
  ).replace(/\/+$/, '');

  const explicitChangeOrigin =
    process.env.REACT_APP_PROXY_CHANGE_ORIGIN ??
    process.env.VITE_PROXY_CHANGE_ORIGIN ??
    env.REACT_APP_PROXY_CHANGE_ORIGIN ??
    env.VITE_PROXY_CHANGE_ORIGIN;
  const changeOrigin = explicitChangeOrigin
    ? explicitChangeOrigin === 'true'
    : /^https:\/\//i.test(proxyTarget);

  const apiBaseUrl =
    process.env.REACT_APP_API_BASE_URL ??
    process.env.VITE_API_BASE_URL ??
    env.REACT_APP_API_BASE_URL ??
    env.VITE_API_BASE_URL ??
    '';

  const port = Number(process.env.PORT || env.PORT || 3000);

  return {
    base,
    envPrefix: ['VITE_', 'REACT_APP_'],
    plugins: [react(), emitAssetManifestPlugin(base)],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    define: {
      'process.env.NODE_ENV': JSON.stringify(mode),
      'process.env.PUBLIC_URL': JSON.stringify(''),
      'process.env.REACT_APP_API_BASE_URL': JSON.stringify(apiBaseUrl),
    },
    server: {
      host: true,
      port,
      strictPort: false,
      allowedHosts: true,
      proxy: {
        '^/star(?:/|$)': {
          target: proxyTarget,
          changeOrigin,
        },
        '^/u(?:/|$)': {
          target: proxyTarget,
          changeOrigin,
        },
      },
    },
    preview: {
      host: true,
      port: 4173,
      allowedHosts: true,
    },
    worker: {
      format: 'es',
      rolldownOptions: {
        output: {
          entryFileNames: 'starstatic/js/[name].[hash].worker.js',
          chunkFileNames: 'starstatic/js/[name].[hash].chunk.js',
          assetFileNames: 'starstatic/media/[name].[hash][extname]',
        },
      },
    },
    build: {
      outDir: 'build',
      emptyOutDir: true,
      sourcemap: false,
      assetsInlineLimit: (filePath) => {
        const resolved = path.resolve(filePath);
        if (resolved.startsWith(assetsDir + path.sep)) {
          return false;
        }
        return undefined;
      },
      rolldownOptions: {
        output: {
          entryFileNames: 'starstatic/js/[name].[hash].js',
          chunkFileNames: 'starstatic/js/[name].[hash].chunk.js',
          assetFileNames: (assetInfo) => {
            const name = assetInfo.names?.[0] || assetInfo.originalFileNames?.[0] || '';
            if (name.endsWith('.css')) {
              return 'starstatic/css/[name].[hash].chunk.css';
            }
            return 'starstatic/media/[name].[hash][extname]';
          },
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/,
                priority: 30,
              },
            ],
          },
        },
      },
    },
  };
});
