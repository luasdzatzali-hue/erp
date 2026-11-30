import { defineConfig, devices } from '@playwright/test';

/**
 * E2E jalur kritis dijalankan pada harness deterministik (tanpa kredensial
 * Firebase). Rute UI normal tetap terlindungi oleh auth + bootstrap Firestore.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3173',
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'Asia/Jakarta',
      use: { ...devices['Desktop Chrome'], timezoneId: 'Asia/Jakarta' }
    },
    {
      name: 'UTC',
      use: { ...devices['Desktop Chrome'], timezoneId: 'UTC' }
    }
  ],
  webServer: {
    command: 'npm run dev -- --port 3173 --strictPort',
    url: 'http://127.0.0.1:3173/e2e-harness.html',
    reuseExistingServer: !process.env.CI,
    timeout: 120000
  }
});
