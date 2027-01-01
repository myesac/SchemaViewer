import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { buildInfo } from './build-info';

const build = buildInfo();

export default defineConfig({
  // The version is in the app itself, and in a file beside it, so that a tab that is still open can see
  // that the server has a newer one. See src/lib/app-version.ts.
  define: { __BUILD__: JSON.stringify(build) },
  plugins: [react(), { name: 'version-file', apply: 'build', generateBundle() {

    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(build) });

  } }],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3001', '/git-proxy': 'http://localhost:3001' } },
  build: {
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      output: {
        // Monaco is most of the download and rarely changes: keep it in its own file so
        // app updates do not make browsers fetch it again.
        manualChunks: (id) => (id.includes('node_modules/monaco-editor') ? 'monaco' : undefined),
      },
    },
  },
});
