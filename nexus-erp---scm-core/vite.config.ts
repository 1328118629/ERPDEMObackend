import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        // IMPORTANT: prevent "white screen" confusion from port auto-increment (5173 -> 5174).
        // We always use the canonical dev port and fail fast if it's already taken.
        port: 5173,
        strictPort: true,
        // Bind IPv6 any-address so Windows "localhost" (::1) works reliably.
        // This also accepts IPv4-mapped connections in most environments.
        host: '::',
        proxy: {
          '/api': {
            target: 'http://localhost:4000',
            changeOrigin: true,
          },
          '/graphql': {
            target: 'http://localhost:4000',
            changeOrigin: true,
          },
          '/health': {
            target: 'http://localhost:4000',
            changeOrigin: true,
          },
        },
      },
      plugins: [react()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
