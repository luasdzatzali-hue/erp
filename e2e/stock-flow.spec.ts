import { expect, test } from '@playwright/test';

const TIMEZONES: Record<string, { timezone: string; shiftKey: string }> = {
  'Asia/Jakarta': { timezone: 'Asia/Jakarta', shiftKey: '2026-11-30-S1' },
  UTC: { timezone: 'UTC', shiftKey: '2026-11-29-S3' }
};

test('request → receive → usage → on-hand konsisten di dua timezone', async ({ page }) => {
  const expected = TIMEZONES[test.info().project.name];
  expect(expected, `timezone project tidak dikenal: ${test.info().project.name}`).toBeDefined();

  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto('/e2e-harness.html');

  await expect(page.locator('#timezone')).toHaveText(expected.timezone);
  await expect(page.locator('#shift-fixed')).toHaveText(expected.shiftKey);
  await expect(page.locator('#onhand')).toHaveText('0|KOSONG|0');
  await expect(page.locator('#reconciliation')).toHaveText('0|0');

  await page.locator('#btn-request').click();
  await expect(page.locator('#state-summary')).toHaveText('requests=1;receipts=0;usages=0');

  await page.locator('#btn-receive').click();
  await expect(page.locator('#state-summary')).toHaveText('requests=1;receipts=1;usages=0');
  await expect(page.locator('#last-receipt')).toContainText('rec_req_e2e_req_1/RCV-');
  await expect(page.locator('#onhand')).toHaveText('100|AMAN|1');

  await page.locator('#btn-usage').click();
  await expect(page.locator('#last-usage')).toContainText('USE-E2E-001/ISSUE');
  await expect(page.locator('#onhand')).toHaveText('50|AMAN|1');
  await expect(page.locator('#reconciliation')).toHaveText('0|0');

  await page.locator('#btn-retry').click();
  await expect(page.locator('#retry-result')).toHaveText('DITOLAK');
  await expect(page.locator('#state-summary')).toHaveText('requests=1;receipts=1;usages=1');
  expect(pageErrors).toEqual([]);
});
