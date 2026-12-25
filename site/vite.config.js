import { defineConfig } from 'vite';
import vaultPlugin from './plugins/vaultPlugin.js';

export default defineConfig({
  base: './',
  plugins: [vaultPlugin()],
  server: {
    port: 5173,
    open: false,
    fs: {
      allow: ['..']
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
