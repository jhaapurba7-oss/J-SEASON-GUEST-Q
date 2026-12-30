import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.BASE_URL || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ headless: true });
const failures = [];
try {
  const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
  page.on('pageerror', error => failures.push(error.message));
  await page.route('**/rest/v1/**', route => route.abort());
  await page.route('**/auth/v1/**', route => route.abort());
  await page.route('**/realtime/v1/**', route => route.abort());

  const guestResponse = await page.goto(base + '/index.html', { waitUntil: 'domcontentloaded' });
  assert.equal(guestResponse.status(), 200, 'guest page must load');
  await page.waitForTimeout(700);
  assert.ok(await page.locator('body').count(), 'guest document must render');

  const staff = await browser.newPage({ viewport: { width: 1365, height: 900 } });
  staff.on('pageerror', error => failures.push(error.message));
  await staff.route('**/rest/v1/**', route => route.abort());
  await staff.route('**/auth/v1/**', route => route.abort());
  await staff.route('**/realtime/v1/**', route => route.abort());
  const staffResponse = await staff.goto(base + '/staff.html', { waitUntil: 'domcontentloaded' });
  assert.equal(staffResponse.status(), 200, 'staff page must load');
  await staff.waitForTimeout(700);
  assert.ok(await staff.locator('#login').count(), 'receiver login form must exist');
  assert.ok(await staff.locator('#itemform').count(), 'menu item creation form must exist');
  assert.ok(await staff.locator('#itemsearch').count(), 'menu search must exist');
  assert.ok(await staff.locator('#import').count(), 'menu import action must exist');
  assert.deepEqual(failures, [], 'pages must not throw uncaught JavaScript exceptions');
  console.log('Browser startup smoke passed: guest page and staff/menu controls render. Supabase network was deliberately blocked; this is not an order lifecycle test.');
} finally {
  await browser.close();
}
