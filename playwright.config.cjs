const { defineConfig } = require('@playwright/test');
const { existsSync } = require('node:fs');

const preinstalledBrowser = '/root/.cache/ms-playwright/chromium_headless_shell-1161/chrome-linux/headless_shell';

module.exports = defineConfig({
  testDir: './scripts/skyquest',
  testMatch: '**/*.spec.cjs',
  timeout: 120000,
  expect: { timeout: 12000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`,
    headless: true,
    launchOptions: existsSync(preinstalledBrowser) ? { executablePath: preinstalledBrowser } : {},
    viewport: { width: 1440, height: 1000 },
    actionTimeout: 15000,
    navigationTimeout: 30000,
  },
});
