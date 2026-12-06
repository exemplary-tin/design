import { defineConfig, devices } from '@playwright/test'

/**
 * Browser checks for each milestone step, against the production build served under /design/
 * (the same path as GitHub Pages). "desktop" is Chromium with a mouse; "ipad" is WebKit with touch,
 * the closest stand-in for iPad Safari. Run with: npm run e2e
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/design/',
    trace: 'off',
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/design/',
    reuseExistingServer: false,
    timeout: 180_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'ipad', use: { ...devices['iPad Pro 11'] } },
  ],
})
