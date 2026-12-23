import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  test: { globals: true, environment: 'jsdom', environmentOptions: { jsdom: { url: 'http://localhost/' } },
    // Keep parallel workers from oversubscribing slower Windows CI runners:
    // the full-profile axe scan shares the CPU with every other test file.
    mockReset: true, maxWorkers: 2, include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['src/testSetup.ts'], },
});
