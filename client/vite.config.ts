import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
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
