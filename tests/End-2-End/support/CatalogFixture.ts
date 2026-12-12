import { expect } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import type { MagentoApi } from './MagentoApi';
import { magerun } from './magerun';

interface Product {
    sku: string;
    name: string;
    price: number;
}

export interface SimpleProduct extends Product {
    id: number;
}

export interface Component {
    product: SimpleProduct;
    quantity: number;
}

export interface Pack extends Product {
    contents: Component[];
}

export interface SavedPack extends Pack {
    id: number;
}

interface StoredProduct extends Product {
    id: number;
    type_id: string;
    extension_attributes: {
        website_ids: number[];
        stock_item: { qty: number; is_in_stock: boolean };
        aggregate_relations: { product_id: number; qty: number }[];
        configurable_product_links: number[];
    };
}

const attributeSetId = 4;
const websiteIds = [1];

/** Each journey gets its own products so earlier orders cannot affect available stock. */
export class CatalogFixture {
    readonly keyword = 'kit-' + randomUUID().slice(0, 12);
    private readonly products = new Set<string>();
    private readonly attributes = new Set<string>();

    constructor(private readonly api: MagentoApi, private readonly modules: string[]) {}

    /** Whether the store checks each component before offering the kit for sale. */
    get hasLiveInventory(): boolean {
        return this.modules.includes('Nfourteen_InventoryAggregateProduct');
    }

    /** Create an in-stock component hidden from individual sale in the catalog. */
    async simpleProduct(name: string, { price = 5, stock = 100 } = {}): Promise<SimpleProduct> {
        return this.createSimple(name, price, stock);
    }

    /** Define the kit the merchant will create, including the quantities in one kit. */
    pack(name: string, price: number, contents: Component[]): Pack {
        const links = contents.map(({ product, quantity }) => [product.sku, quantity]);
        const sku = this.reserveSku(['aggregate', name, price, links]);
        return { sku, name: `${name} ${this.keyword}`, price, contents };
    }

    /** Prepare a kit that is already for sale when the journey begins. */
    async createPack(name: string, price: number, contents: Component[]): Promise<SavedPack> {
        const pack = this.pack(name, price, contents);
        await this.api.post('products', {
            product: {
                ...this.productFields(pack), type_id: 'aggregate', visibility: 4,
                extension_attributes: {
                    website_ids: websiteIds,
                    stock_item: { use_config_manage_stock: false, manage_stock: true, is_in_stock: true },
                    aggregate_relations: this.relations(pack),
                },
            },
        });
        return this.publishPack(pack);
    }

    /** Verify the saved contents and make the kit available on the storefront. */
    async publishPack(pack: Pack): Promise<SavedPack> {
        const stored = await this.readProduct(pack, 'aggregate');
        const links = stored.extension_attributes.aggregate_relations;
        expect(links, pack.sku).toHaveLength(pack.contents.length);
        for (const link of this.relations(pack)) {
            expect(links, pack.sku).toContainEqual(expect.objectContaining(link));
        }
        await magerun(['sys:cron:run', 'indexer_update_all_views']);
        const kit = { ...pack, id: stored.id };
        await this.expectIndexedInStock(kit);
        return kit;
    }

    /** Require a size for an existing component in a kit that started out in stock. */
    async packWithNewSizeChoice(): Promise<SavedPack> {
        if (!this.hasLiveInventory) {
            const mode = await magerun(['indexer:show-mode', 'cataloginventory_stock']);
            expect(mode, 'The kit must stay listed until the next stock update').toContain('Update by Schedule');
        }

        const tube = await this.simpleProduct('Inner tube');
        const patch = await this.simpleProduct('Patch');
        const kit = await this.createPack('Repair kit', 25, [
            { product: tube, quantity: 2 },
            { product: patch, quantity: 3 },
        ]);
        await this.requireSizeChoice(patch);
        // The cart-rejection journey needs the stale index to keep Add to Cart available.
        if (!this.hasLiveInventory) {
            await this.expectIndexedInStock(kit);
        }
        return kit;
    }

    /** Confirm the catalog still lists the kit in stock. */
    private async expectIndexedInStock(kit: SavedPack): Promise<void> {
        const status = await this.api.get<{ stock_status: number }>(`stockStatuses/${kit.sku}`);
        expect(status.stock_status, `Expected an in-stock index entry for ${kit.sku}`).toBe(1);
    }

    /** Check how many units another shopper can buy after the order. */
    async expectSalableQuantity(product: SimpleProduct, expected: number): Promise<void> {
        const quantity = this.modules.includes('Magento_InventorySalesApi')
            ? await this.api.get<number>(`inventory/get-product-salable-quantity/${product.sku}/1`)
            : (await this.api.get<{ qty: number }>(`stockItems/${product.sku}`)).qty;
        expect(quantity, `Salable quantity of ${product.name}`).toBe(expected);
    }

    /** Reserve a SKU unique to this product definition and purchase attempt. */
    private reserveSku(definition: unknown[]): string {
        const hash = createHash('sha256').update(JSON.stringify([attributeSetId, websiteIds, ...definition]));
        const sku = `${this.keyword}-${hash.digest('hex').slice(0, 12)}`;
        this.products.add(sku);
        return sku;
    }

    /** The catalog details shared by kits and their components. */
    private productFields({ sku, name, price }: Product) {
        return {
            sku, name, price, status: 1, attribute_set_id: attributeSetId,
            custom_attributes: [{ attribute_code: 'url_key', value: sku }],
        };
    }

    /** Pair each component with the number of units needed for one kit. */
    private relations(pack: Pack) {
        return pack.contents.map(({ product, quantity }) => ({ product_id: product.id, qty: quantity }));
    }

    /** Check the saved product matches the expected name, price, type and website. */
    private async readProduct(product: Product, type: string): Promise<StoredProduct> {
        const stored = await this.api.get<StoredProduct>(`products/${product.sku}`);
        expect(stored, product.sku).toMatchObject({
            sku: product.sku, name: product.name, price: product.price, type_id: type,
            extension_attributes: { website_ids: websiteIds },
        });
        return stored;
    }

    /** Create a component or size variant and verify its starting stock. */
    private async createSimple(
        name: string,
        price: number,
        stock: number,
        options: { attribute_code: string; value: string }[] = [],
    ): Promise<SimpleProduct> {
        const sku = this.reserveSku(['simple', name, price, stock, options]);
        const product = { sku, name: `${name} ${this.keyword}`, price };
        const fields = this.productFields(product);
        await this.api.post('products', {
            product: {
                ...fields, type_id: 'simple', visibility: 1, weight: 1,
                custom_attributes: [...fields.custom_attributes, ...options],
                extension_attributes: {
                    website_ids: websiteIds,
                    stock_item: { qty: stock, is_in_stock: true, manage_stock: true },
                },
            },
        });
        const stored = await this.readProduct(product, 'simple');
        expect(stored.extension_attributes.stock_item, sku).toMatchObject({ qty: stock, is_in_stock: true });
        return { ...product, id: stored.id };
    }

    /** Add a single size choice to the product attribute set. */
    private async createSizeAttribute() {
        const code = this.keyword.replaceAll('-', '_');
        this.attributes.add(code);
        const attribute = await this.api.post<{ attribute_id: number }>('products/attributes', {
            attribute: {
                attribute_code: code, default_frontend_label: 'Kit size', frontend_input: 'select',
                scope: 'global', is_user_defined: true, is_required: false, options: [{ label: 'One size' }],
            },
        });
        const groups = await this.api.get<{ items: { attribute_group_id: string }[] }>(
            'products/attribute-sets/groups/list?searchCriteria[filter_groups][0][filters][0][field]=attribute_set_id'
            + `&searchCriteria[filter_groups][0][filters][0][value]=${attributeSetId}`
        );
        const group = groups.items[0];
        if (!group) {
            throw new Error(`No group found for attribute set ${attributeSetId}`);
        }
        await this.api.post('products/attribute-sets/attributes', {
            attributeSetId, attributeGroupId: Number(group.attribute_group_id), attributeCode: code, sortOrder: 999,
        });
        const options = await this.api.get<{ label: string; value: string }[]>(`products/attributes/${code}/options`);
        const option = options.find(item => item.label === 'One size');
        if (!option?.value) {
            throw new Error(`Missing One size option for ${code}`);
        }
        return { code, id: attribute.attribute_id, value: option.value };
    }

    /** Make the linked component require a size and verify its in-stock variant. */
    private async requireSizeChoice(child: SimpleProduct): Promise<void> {
        const size = await this.createSizeAttribute();
        const variant = await this.createSimple('One size patch', child.price, 100, [
            { attribute_code: size.code, value: size.value },
        ]);
        await this.api.put(`products/${child.sku}`, {
            product: {
                sku: child.sku, type_id: 'configurable', attribute_set_id: attributeSetId,
                extension_attributes: {
                    configurable_product_options: [{
                        attribute_id: String(size.id), label: 'Kit size', position: 0,
                        values: [{ value_index: Number(size.value) }],
                    }],
                    configurable_product_links: [variant.id],
                    stock_item: { use_config_manage_stock: true, is_in_stock: true },
                },
            },
        });
        const saved = await this.api.get<StoredProduct>(`products/${child.sku}`);
        expect(saved, child.sku).toMatchObject({
            id: child.id, type_id: 'configurable', extension_attributes: { configurable_product_links: [variant.id] },
        });
    }

    /** Remove only this journey's products and temporary size attribute, including after a failed save. */
    async removeAll(): Promise<void> {
        const paths = [
            ...Array.from(this.products, sku => `products/${sku}`).reverse(),
            ...Array.from(this.attributes, code => `products/attributes/${code}`),
        ];
        const errors = [];
        for (const path of paths) {
            try {
                await this.api.remove(path);
            } catch (error) {
                errors.push(error);
            }
        }
        if (errors.length) {
            throw new AggregateError(errors, `Could not clean up ${this.keyword}: ${errors.join(', ')}`);
        }
    }
}
