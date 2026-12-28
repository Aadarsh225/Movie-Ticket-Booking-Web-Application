import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
  // Libraries change rarely, so returning visitors keep them cached when our own code is updated.
  build: { rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] } } } },
  test: {
    environment: 'jsdom',
    globals: true,
    env: { VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_unit' },
    setupFiles: './tests/setup.js',
    // Longer than one wait in tests/setup.js.
    testTimeout: 20_000,
  },
});
