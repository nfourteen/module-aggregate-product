import { test } from '../support/fixtures';

test('The merchant can combine selections from different searches into one kit', async ({
    catalog, form,
}) => {
    const bell = await catalog.simpleProduct('Bell', { price: 5 });
    const light = await catalog.simpleProduct('Light', { price: 50 });

    const picker = await form.openPickerForNewPack();
    await picker.expectPageSizeAtMost(20);

    await test.step('A keyword finds both products and a price range narrows the results', async () => {
        await picker.search(catalog.keyword);
        await picker.expectResults(bell, light);
        await picker.filterByPrice({ from: 40, to: 60 });
        await picker.expectActiveFilters(2);
        await picker.expectResults(light);
        await picker.select(light);
    });

    await test.step('Selecting the bell in a new search keeps the light selected', async () => {
        await picker.clearFilters();
        await picker.search(bell.sku);
        await picker.expectResults(bell);
        await picker.select(bell);
        await picker.addSelected();
        await form.expectChildren(bell, light);
    });
});
