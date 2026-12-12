import type { APIRequestContext, APIResponse } from '@playwright/test';

export const adminCredentials = {
    username: process.env.ADMIN_USER || 'e2e_admin',
    password: process.env.ADMIN_PASSWORD || 'E2eAdminPassword1',
};

/** Catalog and inventory access for the test store. */
export class MagentoApi {
    private constructor(private readonly request: APIRequestContext, private readonly token: string) {}

    /** Use the supplied token or authenticate with the test store. */
    static async connect(request: APIRequestContext): Promise<MagentoApi> {
        if (process.env.ADMIN_TOKEN) {
            return new MagentoApi(request, process.env.ADMIN_TOKEN);
        }

        const response = await request.post('integration/admin/token', { data: adminCredentials, maxRedirects: 0 });
        if (!response.ok()) {
            throw new Error(`Magento REST login failed (HTTP ${response.status()}). Check ADMIN_TOKEN or the test admin.`);
        }
        const token = await response.json();
        if (typeof token !== 'string' || !token) {
            throw new Error('Magento REST login did not return an admin token.');
        }
        return new MagentoApi(request, token);
    }

    /** Read the current state of a store resource. */
    async get<T>(path: string): Promise<T> {
        return (await this.send('GET', path)).json();
    }

    /** Create a catalog record or assign an attribute. */
    async post<T>(path: string, data: object): Promise<T> {
        return (await this.send('POST', path, data)).json();
    }

    /** Update a component without breaking its link to the kit. */
    async put(path: string, data: object): Promise<void> {
        await this.send('PUT', path, data);
    }

    /** Remove one fixture by its exact key, allowing for an incomplete save. */
    async remove(path: string): Promise<void> {
        await this.send('DELETE', path);
    }

    /** Send an authenticated request and report the failing operation if the store rejects it. */
    private async send(method: string, path: string, data?: object): Promise<APIResponse> {
        const response = await this.request.fetch(path, {
            method, data, maxRedirects: 0, headers: { Authorization: `Bearer ${this.token}` },
        });
        if (method === 'DELETE' && response.status() === 404) {
            return response;
        }
        if (!response.ok()) {
            throw new Error(`${method} ${path} returned ${response.status()}: ${(await response.text()).slice(0, 400)}`);
        }
        return response;
    }
}
