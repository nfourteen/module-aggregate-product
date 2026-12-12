import { test } from '../support/fixtures';

test('A guest buys two repair kits and reserves four tubes and six patches', async ({
    catalog, form, shopper, orders,
}) => {
    const tube = await catalog.simpleProduct('Inner tube', { stock: 100 });
    const patch = await catalog.simpleProduct('Patch', { stock: 100 });
    const kit = catalog.pack('Repair kit', 25, [
        { product: tube, quantity: 2 },
        { product: patch, quantity: 3 },
    ]);

    const savedKit = await test.step('The merchant saves the quantities included in one kit', async () => {
        await form.createPack(kit);
        await form.expectSavedContents(kit.contents);
        return catalog.publishPack(kit);
    });

    const orderNumber = await test.step('The guest adds two kits and checks out', async () => {
        await shopper.openProduct(savedKit);
        await shopper.addToCart(2);
        return shopper.checkOutAsGuest();
    });

    await test.step('The order shows two kits and lists the contents of one kit', async () => {
        await orders.open(orderNumber);
        await orders.expectOrdered(kit, 2);
        await orders.expectIncluded(kit.contents);
    });

    await test.step('Only the remaining components are available to other shoppers', async () => {
        await catalog.expectSalableQuantity(tube, 96);
        await catalog.expectSalableQuantity(patch, 94);
    });
});
