import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const backendTarget = process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:4000';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': backendTarget,
      '/health': backendTarget,
      '^/checkout/[^/]+/(session|status)$': {
        target: backendTarget,
        changeOrigin: true,
      },
    },
  },
});
