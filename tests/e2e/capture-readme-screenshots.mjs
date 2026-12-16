import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const outDir = path.resolve('docs/public/images');
fs.mkdirSync(outDir, { recursive: true });

const WEB_URL = process.env.WEB_URL || 'http://localhost:5173';
const STATUS_URL = process.env.STATUS_URL || 'http://localhost:3002/acme-cloud-status';

let browser;
try {
  browser = await chromium.launch({ headless: true });
} catch {
  browser = await chromium.launch({ headless: true, channel: 'msedge' });
}

const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

// 1. Login with demo account
await page.goto(`${WEB_URL}/login`, { waitUntil: 'networkidle' });
await page.fill('input[type="email"], input[name="email"]', 'demo@apiwatch.local');
await page.fill('input[type="password"], input[name="password"]', 'DemoPassword!2026');
await page.click('button[type="submit"]');
await page.waitForTimeout(2500);

// 2. Dashboard / Command Center
await page.goto(`${WEB_URL}/`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(outDir, 'dashboard.png'), fullPage: false });

// 3. Services
await page.goto(`${WEB_URL}/services`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(outDir, 'services.png'), fullPage: false });

// 4. Incidents
await page.goto(`${WEB_URL}/incidents`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(outDir, 'incidents.png'), fullPage: false });

// 5. Public Status Page
await page.goto(STATUS_URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await page.screenshot({ path: path.join(outDir, 'status-page.png'), fullPage: false });

await browser.close();
console.info(`Saved 4 screenshots to ${outDir}`);
