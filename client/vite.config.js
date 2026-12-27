import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
  test: {
    environment: 'jsdom',
    globals: true,
    env: { VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_unit' },
    setupFiles: './tests/setup.js',
  },
});
