import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { AdminAggregateProductForm } from './AdminAggregateProductForm';
import { AdminOrderView } from './AdminOrderView';
import { CatalogFixture } from './CatalogFixture';
import { LumaStorefront } from './LumaStorefront';
import { adminCredentials, MagentoApi } from './MagentoApi';

interface WorkerFixtures {
    api: MagentoApi;
    adminSession: Awaited<ReturnType<BrowserContext['storageState']>>;
}

interface JourneyFixtures {
    catalog: CatalogFixture;
    adminPage: Page;
    form: AdminAggregateProductForm;
    orders: AdminOrderView;
    shopper: LumaStorefront;
}

/** Fail the journey on uncaught browser errors. */
function collectPageErrors(page: Page): Error[] {
    const errors: Error[] = [];
    page.on('pageerror', error => {
        // Chromium can report a navigation animation abort when the destination has no view-transition opt-in.
        if (error.name === 'InvalidStateError'
            && error.message === 'Transition was aborted because of invalid state. ViewTransition opt-in disabled') {
            return;
        }
        console.error(page.url(), error);
        errors.push(error);
    });
    return errors;
}

/** Each journey has its own catalog, merchant page and guest cart. */
export const test = base.extend<JourneyFixtures, WorkerFixtures>({
    /** Prepare catalog data independently of the shopper's session. */
    api: [async ({ playwright }, use, worker) => {
        const root = process.env.REST_BASE_URL || worker.project.use.baseURL!;
        const request = await playwright.request.newContext({
            baseURL: new URL('rest/all/V1/', root).href,
            ignoreHTTPSErrors: true,
        });
        try {
            await use(await MagentoApi.connect(request));
        } finally {
            await request.dispose();
        }
    }, { scope: 'worker' }],

    /** Sign in the merchant once per worker. */
    adminSession: [async ({ browser }, use, worker) => {
        const page = await browser.newPage({ baseURL: worker.project.use.baseURL, ignoreHTTPSErrors: true });
        const errors = collectPageErrors(page);
        let session;
        try {
            await page.goto(process.env.ADMIN_PATH || 'admin');
            await page.locator('#username').fill(adminCredentials.username);
            await page.locator('#login').fill(adminCredentials.password);
            await page.getByRole('button', { name: 'Sign in', exact: true }).click();
            await expect(page.locator('#menu-magento-catalog-catalog')).toBeVisible({ timeout: 30_000 });
            session = await page.context().storageState();
        } finally {
            await page.close();
            expect(errors, 'Admin login JavaScript errors').toEqual([]);
        }
        await use(session);
    }, { scope: 'worker' }],

    /** Keep each journey's catalog changes isolated, even when setup fails. */
    catalog: async ({ api }, use) => {
        const catalog = new CatalogFixture(api, await api.get<string[]>('modules'));
        try {
            await use(catalog);
        } finally {
            await catalog.removeAll();
        }
    },

    /** Start each merchant journey with an authenticated page. */
    adminPage: async ({ browser, baseURL, adminSession }, use) => {
        const page = await browser.newPage({ baseURL, storageState: adminSession, ignoreHTTPSErrors: true });
        const errors = collectPageErrors(page);
        try {
            const declineAnalytics = page.locator('.admin-usage-notification').getByRole('button', { name: "Don't Allow" });
            await page.addLocatorHandler(declineAnalytics, async button => button.click());
            await use(page);
        } finally {
            await page.close();
            expect(errors, 'Admin JavaScript errors').toEqual([]);
        }
    },

    /** Build kits and choose their components. */
    form: async ({ adminPage }, use) => use(new AdminAggregateProductForm(adminPage)),

    /** Review, invoice and refund the guest's order. */
    orders: async ({ adminPage }, use) => use(new AdminOrderView(adminPage)),

    /** Start a guest session with an empty cart. */
    shopper: async ({ page }, use) => {
        const errors = collectPageErrors(page);
        await use(new LumaStorefront(page));
        expect(errors, 'Storefront JavaScript errors').toEqual([]);
    },
});
