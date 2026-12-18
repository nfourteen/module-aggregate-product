import { expect, type Locator, type Page } from '@playwright/test';
import type { SimpleProduct } from './CatalogFixture';

/** The catalog the merchant searches when choosing components for a kit. */
export class AdminProductPicker {
    constructor(private readonly page: Page) {}

    /** Open the first page of products available to add to the kit. */
    async open(): Promise<void> {
        await this.page.getByRole('button', { name: 'Add Products to Aggregate' }).click();
        await expect(this.modal().locator('[data-ui-id="current-page-input"]')).toBeVisible();
    }

    /** Check that the first page contains products within the page limit. */
    async expectPageSizeAtMost(limit: number): Promise<void> {
        await expect(this.modal().getByText(/\b\d+ records found\b/)).toBeVisible();
        await expect(this.rows().first()).toBeVisible();
        expect(await this.rows().count()).toBeLessThanOrEqual(limit);
    }

    /** Search by keyword while keeping previous selections. */
    async search(keyword: string): Promise<void> {
        const search = this.modal().getByRole('textbox', { name: 'Search by keyword' });
        await search.fill(keyword);
        await search.press('Enter');
    }

    /** Check the total number of matches and the products shown on this page. */
    async expectResults(...products: SimpleProduct[]): Promise<void> {
        const count = new RegExp(`\\b${products.length} records? found\\b`);
        await expect(this.modal().getByText(count)).toBeVisible();
        await expect(this.rows()).toHaveCount(products.length);
        for (const product of products) {
            await expect(this.row(product)).toBeVisible();
        }
    }

    /** Narrow the current search to products in the given price range. */
    async filterByPrice(range: { from: number; to: number }): Promise<void> {
        await this.modal().locator('[data-action="grid-filter-expand"]').click();
        await this.modal().locator('input[name="price[from]"]').fill(String(range.from));
        await this.modal().locator('input[name="price[to]"]').fill(String(range.to));
        await this.modal().locator('[data-action="grid-filter-apply"]').click();
    }

    /** Check how many filters apply to the current selection of products. */
    async expectActiveFilters(count: number): Promise<void> {
        await expect(this.modal().locator('[data-role="filter-list"] li')).toHaveCount(count);
    }

    /** Clear the keyword and filters while keeping the selected products. */
    async clearFilters(): Promise<void> {
        await this.modal().locator('[data-action="grid-filter-reset"]').click();
        await this.expectActiveFilters(0);
    }

    /** Select a component by SKU. */
    async select(product: SimpleProduct): Promise<void> {
        await this.row(product).locator('input[type=checkbox]').check();
    }

    /** Add the products selected across all searches to the kit. */
    async addSelected(): Promise<void> {
        await this.modal().getByRole('button', { name: 'Add Selected Products' }).click();
        await expect(this.modal()).toBeHidden();
    }

    /** Products available for selection on this page. */
    private rows(): Locator {
        return this.modal().locator('[data-role="grid"] tbody tr').filter({ has: this.page.locator('input[type=checkbox]') });
    }

    /** The matching product in the current results. */
    private row(product: SimpleProduct): Locator {
        return this.rows().filter({ hasText: product.sku });
    }

    /** The component picker for the current kit. */
    private modal(): Locator {
        return this.page.locator('.product_form_product_form_aggregate_aggregate_products_modal');
    }
}
