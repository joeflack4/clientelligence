import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist/web', emptyOutDir: true },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8080', '/mcp': 'http://localhost:8080' } },
  test: { root: '.', include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 20000 },
});
