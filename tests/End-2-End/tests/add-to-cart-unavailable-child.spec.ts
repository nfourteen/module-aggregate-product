import { test } from '../support/fixtures';

test.describe('A component in an existing kit now requires a size selection', () => {
    test('With live inventory checks the shopper sees no Add to Cart button', async ({ catalog, shopper }) => {
        test.skip(!catalog.hasLiveInventory, 'This store checks availability when the shopper adds the kit');

        const kit = await catalog.packWithNewSizeChoice();
        await shopper.openProduct(kit);
        await shopper.expectNoAddToCart();
    });

    test('Without live checks the shopper sees an explanation and the cart stays empty', async ({ catalog, shopper }) => {
        test.skip(catalog.hasLiveInventory, 'This store checks availability on the product page');

        const kit = await catalog.packWithNewSizeChoice();
        await shopper.openProduct(kit);
        await shopper.expectAddToCartRejected(1, 'The item cannot be added to the shopping cart.');
        await shopper.expectEmptyCart();
    });
});
