import { expect, type Locator, type Page } from '@playwright/test';
import { openAdminDashboard } from './AdminDashboard';
import type { Component, Pack } from './CatalogFixture';

/** The merchant's order details, invoices and credit memos. */
export class AdminOrderView {
    constructor(private readonly page: Page) {}

    /** Find the order using the number the guest received at checkout. */
    async open(orderNumber: string): Promise<void> {
        await openAdminDashboard(this.page);
        await this.page.locator('#menu-magento-sales-sales > a').click();
        await this.page.locator('[data-ui-id="menu-magento-sales-sales-order"] a').click();
        const search = this.page.getByRole('textbox', { name: 'Search by keyword' });
        await search.fill(orderNumber);
        await search.press('Enter');

        const row = this.page.locator('[data-role="grid"] tbody tr', { hasText: orderNumber });
        await expect(row).toHaveCount(1, { timeout: 30_000 });
        await row.getByRole('link', { name: 'View' }).click();
        await expect(this.page.locator('h1')).toContainText(orderNumber);
    }

    /** Check which kit the guest ordered and how many. */
    async expectOrdered(pack: Pack, quantity: number): Promise<void> {
        await expect(this.productRow(pack)).toContainText(pack.name);
        await this.expectQuantity(pack, 'Ordered', quantity);
    }

    /** The Includes list shows quantities per kit, even when the guest buys several kits. */
    async expectIncluded(contents: Component[]): Promise<void> {
        const items = this.page.locator('.edit-order-table');
        await expect(items.locator('tr.options-label')).toContainText('Includes');
        for (const { product, quantity } of contents) {
            await expect(items.locator('.option-value', { hasText: product.name })).toHaveText(`${quantity} x ${product.name}`);
        }
    }

    /** Invoice the full order. */
    async invoiceEverything(): Promise<void> {
        await this.page.locator('#order_invoice').click();
        await this.page.getByRole('button', { name: 'Submit Invoice', exact: true }).click();
        await this.expectSuccess('The invoice has been created.');
    }

    /** Refund the full invoice offline using the quantities proposed on the credit memo. */
    async refundEverythingOffline(): Promise<void> {
        await this.page.locator('#order_creditmemo').click();
        await this.page.getByRole('button', { name: 'Refund Offline' }).click();
        await this.expectSuccess('You created the credit memo.');
    }

    /** Check how many whole kits the merchant credited. */
    async expectRefunded(pack: Pack, quantity: number): Promise<void> {
        await this.expectQuantity(pack, 'Refunded', quantity);
    }

    /** The order line for the kit itself. */
    private productRow(pack: Pack): Locator {
        return this.page.locator('.edit-order-table > tbody > tr', {
            has: this.page.locator('.product-sku-block', { hasText: pack.sku }),
        });
    }

    /** Check the kit quantity for one stage of the order. */
    private async expectQuantity(pack: Pack, label: string, quantity: number): Promise<void> {
        const row = this.productRow(pack).locator('tr').filter({ has: this.page.getByText(label, { exact: true }) });
        await expect(row.locator('td')).toHaveText(String(quantity));
    }

    /** Confirm that Magento accepted the merchant's action. */
    private async expectSuccess(message: string): Promise<void> {
        await expect(this.page.getByText(message, { exact: true })).toBeVisible({ timeout: 60_000 });
    }
}
