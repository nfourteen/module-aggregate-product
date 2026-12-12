import { test } from '../support/fixtures';

test('Refunding two kits with several components credits exactly two kits', async ({
    catalog, shopper, orders,
}) => {
    const tube = await catalog.simpleProduct('Inner tube');
    const patch = await catalog.simpleProduct('Patch');
    const kit = await catalog.createPack('Repair kit', 25, [
        { product: tube, quantity: 1 },
        { product: patch, quantity: 2 },
    ]);

    await shopper.openProduct(kit);
    await shopper.addToCart(2);
    const orderNumber = await shopper.checkOutAsGuest();

    await orders.open(orderNumber);
    await orders.invoiceEverything();
    await orders.refundEverythingOffline();

    await orders.open(orderNumber);
    await orders.expectRefunded(kit, 2);
});
