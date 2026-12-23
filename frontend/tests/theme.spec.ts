import { test, expect, type Page } from '@playwright/test';

type LonLat = [number, number];

const user = { id: 7, name: 'Teste', email: 'test@example.test', riding_preference: 'mixed' };
const cors = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Headers': '*',
	'Access-Control-Allow-Methods': '*'
};
const LIGHT_STYLE_PATH = '/gl/voyager-gl-style/';
const STEP_COUNT = 50;
const coordinates: LonLat[] = Array.from({ length: STEP_COUNT + 1 }, (_, index) => [
	-48.5,
	-27 - (2.5 * index) / STEP_COUNT
]);
const route = {
	geometry: { coordinates },
	duration: 12_000,
	distance: 280_000,
	legs: [
		{
			annotation: {
				duration: Array(STEP_COUNT).fill(12_000 / STEP_COUNT),
				distance: Array(STEP_COUNT).fill(280_000 / STEP_COUNT)
			},
			steps: [{ distance: 280_000, duration: 12_000 }]
		}
	]
};
const forecast = {
	city: { name: 'Litoral' },
	list: [
		{
			dt: Math.floor(Date.now() / 1000),
			main: { temp: 20, feels_like: 20, humidity: 60 },
			wind: { speed: 2 },
			weather: [{ description: 'céu limpo', icon: '01d' }],
			visibility: 10000
		}
	]
};

async function openApp(page: Page) {
	const errors: string[] = [];
	const styleRequests: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.route('**/up', (request) => request.fulfill({ body: 'ok', headers: cors }));
	await page.route('**/api/v1/**', (request) => {
		if (request.request().method() === 'OPTIONS')
			return request.fulfill({ status: 204, headers: cors });
		if (request.request().url().endsWith('/auth/me'))
			return request.fulfill({ json: { user }, headers: cors });
		return request.fulfill({ json: { routes: [], total: 0 }, headers: cors });
	});
	await page.route('https://basemaps.cartocdn.com/**', (request) => {
		const url = request.request().url();
		styleRequests.push(url);
		const background = url.includes(LIGHT_STYLE_PATH) ? '#fbf8f3' : '#17212b';
		return request.fulfill({
			json: {
				version: 8,
				sources: {},
				layers: [
					{ id: 'background', type: 'background', paint: { 'background-color': background } }
				]
			},
			headers: cors
		});
	});
	await page.route('**/api/geocode**', (request) => {
		const query = new URL(request.request().url()).searchParams.get('q') ?? '';
		const destination = query.startsWith('Dest');
		return request.fulfill({
			json: [
				{
					label: destination ? 'Destino Longe' : 'Origem Perto',
					lat: destination ? -29.5 : -27,
					lon: -48.5
				}
			]
		});
	});
	await page.route('**/api/route?**', (request) =>
		request.fulfill({ json: { code: 'Ok', routes: [route] } })
	);
	await page.route('**/api/forecast**', (request) => request.fulfill({ json: forecast }));
	await page.route('**/api/road-pois**', (request) => request.fulfill({ json: [] }));
	await page.goto('/login');
	await page.evaluate((storedUser) => {
		localStorage.setItem('trackride:token', 'test-token');
		localStorage.setItem('trackride:user', JSON.stringify(storedUser));
	}, user);
	await page.goto('/');
	return { errors, styleRequests };
}

async function planRoute(page: Page) {
	await page.getByRole('button', { name: 'Buscar', exact: true }).click();
	await page.getByPlaceholder('De onde você sai?').fill('Origem');
	await page.getByRole('button', { name: 'Origem Perto' }).click();
	await page.getByPlaceholder('Para onde vai?').fill('Destino');
	await page.getByRole('button', { name: 'Destino Longe' }).click();
	await page.getByRole('button', { name: 'Buscar rota' }).click();
	await expect(page.getByRole('button', { name: 'Começar rota', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Mapa', exact: true }).click();
	await page.addStyleTag({ content: '.maplibregl-marker { visibility: hidden !important; }' });
}

async function chooseTheme(page: Page, label: string) {
	await page.getByRole('button', { name: 'Perfil', exact: true }).click();
	await page.getByRole('radio', { name: label }).click();
	await page.getByRole('button', { name: 'Mapa', exact: true }).click();
}

async function mapMiddleRow(page: Page) {
	const shot = await page.locator('.maplibregl-canvas').screenshot();
	return page.evaluate(async (encoded) => {
		const blob = await (await fetch(`data:image/png;base64,${encoded}`)).blob();
		const bitmap = await createImageBitmap(blob);
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const context = canvas.getContext('2d')!;
		context.drawImage(bitmap, 0, 0);
		const { data } = context.getImageData(0, Math.floor(bitmap.height / 2), bitmap.width, 1);
		let routePixels = 0;
		for (let i = 0; i < data.length; i += 4)
			if (data[i + 2] > 150 && data[i + 2] - data[i] > 80) routePixels++;
		return { routePixels, backgroundLuma: (data[0] + data[1] + data[2]) / 3 };
	}, shot.toString('base64'));
}

function themeMode(page: Page) {
	return page.evaluate(() => document.documentElement.dataset.mode);
}

test('the light theme chosen in the profile repaints the app and keeps the route on the map', async ({
	page
}) => {
	const { errors, styleRequests } = await openApp(page);
	expect(await themeMode(page)).toBe('dark');
	await planRoute(page);
	await expect.poll(async () => (await mapMiddleRow(page)).routePixels).toBeGreaterThan(0);
	expect((await mapMiddleRow(page)).backgroundLuma).toBeLessThan(80);

	await chooseTheme(page, 'Claro');
	expect(await themeMode(page)).toBe('light');
	await expect.poll(async () => (await mapMiddleRow(page)).backgroundLuma).toBeGreaterThan(200);
	expect((await mapMiddleRow(page)).routePixels).toBeGreaterThan(0);
	expect(styleRequests.some((url) => url.includes(LIGHT_STYLE_PATH))).toBe(true);
	const navBackground = await page
		.getByRole('button', { name: 'Perfil', exact: true })
		.evaluate((button) => {
			let element: Element | null = button;
			while (element) {
				const color = getComputedStyle(element).backgroundColor;
				if (color !== 'rgba(0, 0, 0, 0)') return color;
				element = element.parentElement;
			}
			return '';
		});
	const [red, green, blue] = navBackground.match(/[\d.]+/g)!.map(Number);
	expect(Math.max(red, green, blue)).toBeGreaterThan(navBackground.startsWith('oklch') ? 0.8 : 200);

	await chooseTheme(page, 'Escuro');
	expect(await themeMode(page)).toBe('dark');
	await expect.poll(async () => (await mapMiddleRow(page)).backgroundLuma).toBeLessThan(80);
	expect((await mapMiddleRow(page)).routePixels).toBeGreaterThan(0);
	expect(errors).toEqual([]);
});

test('the chosen theme survives a reload and the automatic option follows the device', async ({
	page
}) => {
	const { errors } = await openApp(page);
	await chooseTheme(page, 'Claro');
	await page.reload();
	expect(await themeMode(page)).toBe('light');
	await page.getByRole('button', { name: 'Perfil', exact: true }).click();
	await expect(page.getByRole('radio', { name: 'Claro' })).toHaveAttribute('aria-checked', 'true');

	await page.emulateMedia({ colorScheme: 'dark' });
	await page.getByRole('radio', { name: 'Automático' }).click();
	expect(await themeMode(page)).toBe('dark');
	await page.emulateMedia({ colorScheme: 'light' });
	await expect.poll(() => themeMode(page)).toBe('light');
	await page.goto('/login');
	expect(await themeMode(page)).toBe('light');
	expect(errors).toEqual([]);
});

test('the landscape profile covers the map behind both display cutouts', async ({ page }) => {
	await page.setViewportSize({ width: 844, height: 390 });
	await openApp(page);
	const session = await page.context().newCDPSession(page);
	await session.send('Emulation.setSafeAreaInsetsOverride', {
		insets: { left: 36, right: 24, top: 22, bottom: 12 }
	});
	await page.getByRole('button', { name: 'Perfil', exact: true }).click();
	const profile = page.locator('.profile-page');
	await expect(profile).toBeVisible();
	await expect(page.locator('.profile-scroll')).toHaveCSS('padding-left', '36px');
	await expect
		.poll(
			async () => {
				const bounds = await profile.boundingBox();
				return bounds && [bounds.x, bounds.y, bounds.width];
			},
			{ timeout: 3000 }
		)
		.toEqual([0, 0, 844]);
});
