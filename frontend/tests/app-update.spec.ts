import { test, expect, type Page } from '@playwright/test';

const user = { id: 7, name: 'Teste', email: 'test@example.test', riding_preference: 'mixed' };
const cors = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Headers': '*',
	'Access-Control-Allow-Methods': '*'
};
const INSTALLED_BUILD = 1001;
const APK_URL =
	'https://github.com/br1ansouza/TrackRide/releases/download/apk-latest/TrackRide.apk';

async function openProfile(page: Page, update: () => { status?: number; json: object }) {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.route('**/up', (request) => request.fulfill({ body: 'ok', headers: cors }));
	await page.route('**/api/v1/**', (request) => {
		if (request.request().method() === 'OPTIONS')
			return request.fulfill({ status: 204, headers: cors });
		if (request.request().url().endsWith('/auth/me'))
			return request.fulfill({ json: { user }, headers: cors });
		return request.fulfill({ json: { routes: [], total: 0 }, headers: cors });
	});
	await page.route('https://basemaps.cartocdn.com/**', (request) =>
		request.fulfill({
			json: {
				version: 8,
				sources: {},
				layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#17212b' } }]
			},
			headers: cors
		})
	);
	await page.route('**/api/app-update', (request) => request.fulfill(update()));
	await page.goto('/login');
	await page.evaluate((storedUser) => {
		localStorage.setItem('trackride:token', 'test-token');
		localStorage.setItem('trackride:user', JSON.stringify(storedUser));
	}, user);
	await page.goto('/');
	await page.getByRole('button', { name: 'Perfil', exact: true }).click();
	await expect(page.getByText('Versão instalada: 0.3.1')).toBeVisible();
	return { errors };
}

function checkButton(page: Page) {
	return page.getByRole('button', { name: /Procurar atualização/ });
}

test('a newer build offers the APK download from the release', async ({ page }) => {
	const { errors } = await openProfile(page, () => ({
		json: { versionCode: INSTALLED_BUILD + 1, versionName: '0.3.2', publishedAt: null }
	}));
	await checkButton(page).click();
	const download = page.getByRole('link', { name: /Baixar versão 0\.3\.2/ });
	await expect(download).toBeVisible();
	await expect(download).toHaveAttribute('href', APK_URL);
	expect(errors).toEqual([]);
});

test('the same build reports that the app is up to date', async ({ page }) => {
	const { errors } = await openProfile(page, () => ({
		json: { versionCode: INSTALLED_BUILD, versionName: '0.3.1', publishedAt: null }
	}));
	await checkButton(page).click();
	await expect(page.getByText('Você já está na versão mais recente.')).toBeVisible();
	await expect(page.getByRole('link', { name: /Baixar versão/ })).toHaveCount(0);
	expect(errors).toEqual([]);
});

test('a failed or malformed check asks to try again and recovers on retry', async ({ page }) => {
	const responses = [
		{ status: 502, json: { error: 'manifest unavailable' } },
		{ json: { versionCode: 'x', versionName: '<script>' } },
		{ json: { versionCode: INSTALLED_BUILD + 5, versionName: '0.3.6', publishedAt: null } }
	];
	const { errors } = await openProfile(page, () => responses.shift()!);
	const failure = page.getByText('Não foi possível verificar agora.', { exact: false });
	await checkButton(page).click();
	await expect(failure).toBeVisible();
	await checkButton(page).click();
	await expect(failure).toBeVisible();
	await expect(page.getByRole('link', { name: /Baixar versão/ })).toHaveCount(0);
	await checkButton(page).click();
	await expect(page.getByRole('link', { name: /Baixar versão 0\.3\.6/ })).toBeVisible();
	expect(errors).toEqual([]);
});

test('Android downloads through the native installer and never opens a browser', async ({
	page
}) => {
	await page.addInitScript(() => {
		const state = window as any;
		state.androidBridge = {};
		state.Capacitor = {
			PluginHeaders: [{ name: 'AppUpdate', methods: [{ name: 'install', rtype: 'promise' }] }],
			async nativePromise(plugin: string, method: string, options: unknown) {
				if (plugin === 'AppUpdate') state.install = { method, options };
			}
		};
	});
	const sha256 = 'a'.repeat(64);
	await openProfile(page, () => ({ json: { versionCode: 1002, versionName: '0.3.2', sha256 } }));
	await checkButton(page).click();
	await expect(page.getByRole('link', { name: /Baixar versão/ })).toHaveCount(0);
	await page.getByRole('button', { name: /Baixar versão/ }).click();
	await expect(page.getByText('Confirme a atualização no instalador do Android.')).toBeVisible();
	expect(await page.evaluate(() => (window as any).install)).toEqual({
		method: 'install',
		options: { versionCode: 1002, sha256 }
	});
	expect(page.context().pages()).toHaveLength(1);
});
