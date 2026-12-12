import { expect, type Locator, type Page } from '@playwright/test';
import { openAdminDashboard } from './AdminDashboard';
import { AdminProductPicker } from './AdminProductPicker';
import type { Component, Pack, SimpleProduct } from './CatalogFixture';

/** The merchant's form for building a kit from existing products. */
export class AdminAggregateProductForm {
    constructor(private readonly page: Page) {}

    /** Start a new kit and open its component picker. */
    async openPickerForNewPack(): Promise<AdminProductPicker> {
        await this.openNew();
        const picker = new AdminProductPicker(this.page);
        await picker.open();
        return picker;
    }

    /** Save a kit with the merchant's price and quantities per component. */
    async createPack(pack: Pack): Promise<void> {
        await this.openNew();
        await this.fillGeneral(pack);
        const picker = new AdminProductPicker(this.page);
        await picker.open();
        for (const { product } of pack.contents) {
            await picker.search(product.sku);
            await picker.expectResults(product);
            await picker.select(product);
        }
        await picker.addSelected();
        for (const { product, quantity } of pack.contents) {
            await this.quantityField(product).fill(String(quantity));
        }
        await this.page.locator('#save-button').click();
        await expect(this.page.getByText('You saved the product.', { exact: true })).toBeVisible({ timeout: 60_000 });
    }

    /** Check how many units of each component the saved kit contains. */
    async expectSavedContents(contents: Component[]): Promise<void> {
        for (const { product, quantity } of contents) {
            await expect.poll(async () => Number(await this.quantityField(product).inputValue()), {
                message: `Saved quantity of ${product.name}`,
            }).toBe(quantity);
        }
    }

    /** Check that the kit includes every product selected across searches. */
    async expectChildren(...products: SimpleProduct[]): Promise<void> {
        for (const product of products) {
            await expect(this.childRow(product)).toBeVisible();
        }
    }

    /** Start a new aggregate product from Catalog > Products. */
    private async openNew(): Promise<void> {
        await openAdminDashboard(this.page);
        await this.page.locator('#menu-magento-catalog-catalog > a').click();
        await this.page.locator('[data-ui-id="menu-magento-catalog-catalog-products"] a').click();
        const addProduct = this.page.locator('#add_new_product');
        const aggregate = addProduct.getByText('Aggregate Product', { exact: true });
        // The split button is visible before Magento attaches its dropdown handler.
        await expect(async () => {
            if (!(await aggregate.isVisible())) {
                await addProduct.locator('.action-toggle').click();
            }
            await expect(aggregate).toBeVisible({ timeout: 500 });
        }).toPass({ timeout: 15_000 });
        await aggregate.click();
        await expect(this.page.locator('[data-index="aggregate"]')).toBeVisible({ timeout: 30_000 });
    }

    /** Enter the kit's name and price while preserving the merchant's chosen SKU. */
    private async fillGeneral(pack: Pack): Promise<void> {
        await this.field('sku').fill(pack.sku);
        await this.field('sku').blur();
        await this.field('name').fill(pack.name);
        await this.field('name').blur();
        await expect(this.field('sku')).toHaveValue(pack.sku);
        await this.field('price').fill(String(pack.price));
    }

    /** Find a component in the kit by SKU. */
    private childRow(product: SimpleProduct): Locator {
        return this.page.locator('[data-index="aggregate"] tbody tr', { hasText: product.sku });
    }

    /** The number of units of this component in one kit. */
    private quantityField(product: SimpleProduct): Locator {
        return this.childRow(product).locator('td[data-index="qty"] input');
    }

    /** An editable attribute of the kit itself. */
    private field(index: string): Locator {
        return this.page.locator(`[data-index="${index}"] input[name="product[${index}]"]`);
    }
}
