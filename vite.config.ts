import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

function stampServiceWorkerPlugin() {
  return {
    name: 'stamp-service-worker',
    closeBundle() {
      const swPath = path.resolve(process.cwd(), 'dist', 'sw.js');
      if (fs.existsSync(swPath)) {
        const content = fs.readFileSync(swPath, 'utf8');
        fs.writeFileSync(swPath, content.replace('__BUILD_ID__', String(Date.now())), 'utf8');
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), stampServiceWorkerPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3001',
      '/uploads': 'http://localhost:3001'
    }
  }
});
