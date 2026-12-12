import { expect, type Page } from '@playwright/test';

/** Open the merchant's dashboard. */
export async function openAdminDashboard(page: Page): Promise<void> {
    await page.goto(process.env.ADMIN_PATH || 'admin');
    await expect(page.locator('#nav')).toBeVisible();
}
