import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { SavedPack } from './CatalogFixture';

/** A guest's journey from the kit page to order confirmation. */
export class LumaStorefront {
    constructor(private readonly page: Page) {}

    /** Open the kit and check its name on the product page. */
    async openProduct(pack: SavedPack): Promise<void> {
        await this.page.goto(`catalog/product/view/id/${pack.id}/`);
        await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(pack.name);
    }

    /** Check that the shopper cannot add the kit from its product page. */
    async expectNoAddToCart(): Promise<void> {
        await expect(this.page.locator('#product-addtocart-button')).toHaveCount(0);
    }

    /** Add the requested number of kits and follow the confirmation link to the cart. */
    async addToCart(quantity: number): Promise<void> {
        await this.submitQuantity(quantity);
        const success = this.page.locator('.message-success');
        await expect(success).toContainText('You added', { timeout: 30_000 });
        await success.getByRole('link', { name: 'shopping cart' }).click();
        await expect(this.page.locator('#shopping-cart-table')).toBeVisible();
    }

    /** Try to add the kit and verify that the shopper sees the reason it was rejected. */
    async expectAddToCartRejected(quantity: number, message: string): Promise<void> {
        const [response] = await Promise.all([
            this.page.waitForResponse(candidate =>
                candidate.request().method() === 'POST' && candidate.url().includes('/checkout/cart/add/')
            ),
            this.submitQuantity(quantity),
        ]);
        expect(response.status()).toBeLessThan(500);
        await expect(this.page.getByText(message, { exact: true })).toBeVisible({ timeout: 30_000 });
    }

    /** Check that neither the kit nor any of its components made it into the cart. */
    async expectEmptyCart(): Promise<void> {
        await this.page.goto('checkout/cart/');
        const emptyCart = this.page.locator('.cart-empty');
        await expect(emptyCart.getByText('You have no items in your shopping cart.', { exact: true })).toBeVisible();
    }

    /** Check out with Flat Rate and Check / Money order and return the guest's order number. */
    async checkOutAsGuest(): Promise<string> {
        const proceed = this.page.locator('.checkout-methods-items [data-role="proceed-to-checkout"]');
        const checkoutUrl = /\/checkout(?:\/index\/index)?\/?(?:[?#]|$)/;
        // The cart can render its checkout button before RequireJS attaches the click handler.
        await expect(async () => {
            if (!checkoutUrl.test(this.page.url())) {
                await proceed.click({ timeout: 1_000 });
            }
            await expect(this.page).toHaveURL(checkoutUrl, { timeout: 1_000 });
        }).toPass({ timeout: 15_000 });
        await expect(this.page.locator('#checkout-step-shipping')).toBeVisible({ timeout: 60_000 });
        await this.fillShippingAddress();
        await this.chooseFlatRate();
        await this.page.locator('#checkmo').check();
        await this.page.getByRole('button', { name: 'Place Order', exact: true }).click();
        const number = this.page.locator('.checkout-success p span').first();
        await expect(number).toHaveText(/\S+/, { timeout: 60_000 });
        return (await number.innerText()).trim();
    }

    /** Request the given number of kits from the product page. */
    private async submitQuantity(quantity: number): Promise<void> {
        await this.page.locator('#product_addtocart_form #qty').fill(String(quantity));
        await this.page.locator('#product-addtocart-button').click();
    }

    /** Enter a US delivery address and a unique guest email. */
    private async fillShippingAddress(): Promise<void> {
        const shipping = this.page.locator('#checkout-step-shipping');
        await shipping.locator('#customer-email').fill(`kit-${randomUUID()}@example.com`);
        await shipping.locator('select[name="country_id"]').selectOption('US');
        await shipping.locator('input[name="firstname"]').fill('Erin');
        await shipping.locator('input[name="lastname"]').fill('Example');
        await shipping.locator('input[name="street[0]"]').fill('1 Test Street');
        await shipping.locator('input[name="city"]').fill('Austin');
        await shipping.locator('select[name="region_id"]').selectOption({ label: 'Texas' });
        await shipping.locator('input[name="postcode"]').fill('78701');
        await shipping.locator('input[name="telephone"]').fill('5125550100');
    }

    /** Choose Flat Rate shipping and continue to payment. */
    private async chooseFlatRate(): Promise<void> {
        const methods = this.page.locator('#checkout-step-shipping_method');
        await methods.locator('tr', { hasText: 'Flat Rate' }).locator('input[type=radio]').check({ timeout: 30_000 });
        await this.page.locator('#shipping-method-buttons-container button[data-role="opc-continue"]').click();
        await expect(this.page.locator('#checkout-payment-method-load')).toBeVisible({ timeout: 60_000 });
    }
}
