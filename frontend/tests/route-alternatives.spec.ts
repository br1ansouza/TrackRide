import { test, expect, type Page } from '@playwright/test';

type LonLat = [number, number];

const user = { id: 7, name: 'Teste', email: 'test@example.test', riding_preference: 'mixed' };
const cors = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Headers': '*',
	'Access-Control-Allow-Methods': '*'
};
const ORIGIN_LAT = -27;
const DESTINATION_LAT = -29.5;
const COAST_LON = -48.5;
const INLAND_LON = -49.3;
const STEP_COUNT = 50;
const RAINY_WEST_OF_LON = -48.9;

function path(detourLon: number): LonLat[] {
	return Array.from({ length: STEP_COUNT + 1 }, (_, index) => {
		const progress = index / STEP_COUNT;
		const bulge = Math.sin(progress * Math.PI);
		return [
			COAST_LON + (detourLon - COAST_LON) * bulge,
			ORIGIN_LAT + (DESTINATION_LAT - ORIGIN_LAT) * progress
		];
	});
}

function osrmRoute(coordinates: LonLat[], duration: number, steps: object[]) {
	const distance = 280_000;
	const segments = coordinates.length - 1;
	return {
		geometry: { coordinates },
		duration,
		distance,
		legs: [
			{
				annotation: {
					duration: Array(segments).fill(duration / segments),
					distance: Array(segments).fill(distance / segments)
				},
				steps
			}
		]
	};
}

const pavedSteps = [{ distance: 280_000, duration: 12_000 }];
const fastest = osrmRoute(path(COAST_LON), 12_000, pavedSteps);
const inland = osrmRoute(path(INLAND_LON), 13_800, pavedSteps);
const nearDuplicate = osrmRoute(path(COAST_LON - 0.001), 12_100, pavedSteps);
const unpaved = osrmRoute(path(-47.7), 13_000, [
	{ distance: 270_000, duration: 11_000 },
	{ distance: 10_000, duration: 2_000 }
]);

function forecast(lon: number) {
	const rainy = lon < RAINY_WEST_OF_LON;
	return {
		city: { name: rainy ? 'Serra' : 'Litoral' },
		list: [
			{
				dt: Math.floor(Date.now() / 1000),
				main: { temp: 20, feels_like: 20, humidity: 60 },
				wind: { speed: 2 },
				weather: [{ description: rainy ? 'chuva forte' : 'céu limpo', icon: '01d' }],
				visibility: 10000,
				rain: rainy ? { '3h': 30 } : undefined
			}
		]
	};
}

async function openPlanner(page: Page, routes: object[]) {
	const errors: string[] = [];
	const routeRequests: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.route('**/up', (route) => route.fulfill({ body: 'ok', headers: cors }));
	await page.route('**/api/v1/**', (route) => {
		if (route.request().method() === 'OPTIONS')
			return route.fulfill({ status: 204, headers: cors });
		if (route.request().url().endsWith('/auth/me'))
			return route.fulfill({ json: { user }, headers: cors });
		return route.fulfill({ json: { routes: [], total: 0 }, headers: cors });
	});
	await page.route('https://basemaps.cartocdn.com/**', (route) =>
		route.fulfill({
			json: {
				version: 8,
				sources: {},
				layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#17212b' } }]
			},
			headers: cors
		})
	);
	await page.route('**/api/geocode**', (route) => {
		const query = new URL(route.request().url()).searchParams.get('q') ?? '';
		const destination = query.startsWith('Dest');
		return route.fulfill({
			json: [
				{
					label: destination ? 'Destino Longe' : 'Origem Perto',
					lat: destination ? DESTINATION_LAT : ORIGIN_LAT,
					lon: COAST_LON
				}
			]
		});
	});
	await page.route('**/api/route?**', (route) => {
		routeRequests.push(route.request().url());
		return route.fulfill({ json: { code: 'Ok', routes } });
	});
	await page.route('**/api/forecast**', (route) =>
		route.fulfill({
			json: forecast(Number(new URL(route.request().url()).searchParams.get('lon')))
		})
	);
	await page.route('**/api/road-pois**', (route) => route.fulfill({ json: [] }));
	await page.goto('/login');
	await page.evaluate((storedUser) => {
		localStorage.setItem('trackride:token', 'test-token');
		localStorage.setItem('trackride:user', JSON.stringify(storedUser));
	}, user);
	await page.goto('/');
	await page.getByRole('button', { name: 'Buscar', exact: true }).click();
	await page.getByPlaceholder('De onde você sai?').fill('Origem');
	await page.getByRole('button', { name: 'Origem Perto' }).click();
	await page.getByPlaceholder('Para onde vai?').fill('Destino');
	await page.getByRole('button', { name: 'Destino Longe' }).click();
	await page.getByRole('button', { name: 'Buscar rota' }).click();
	return { errors, routeRequests };
}

test('offers a distinct paved alternative and recalculates weather and score on selection', async ({
	page
}) => {
	const { errors, routeRequests } = await openPlanner(page, [
		inland,
		nearDuplicate,
		unpaved,
		fastest
	]);
	const options = page.getByRole('radio');
	await expect(options).toHaveCount(2);
	expect(routeRequests[0]).toContain('alternatives=1');
	await expect(options.first()).toHaveAttribute('aria-checked', 'true');
	await expect(options.first()).toContainText('Mais rápida');
	await expect(options.first()).toContainText('3h 20min');
	await expect(options.first()).toContainText(/Nota \d+/);
	await expect(options.nth(1)).toContainText('+30 min');
	const fastestScore = await options
		.first()
		.getByText(/Nota \d+/)
		.innerText();

	await page.getByRole('button', { name: 'Escolher esta rota, +30 min' }).click();
	await expect(options.nth(1)).toHaveAttribute('aria-checked', 'true');
	await expect(options.nth(1)).toContainText(/Nota \d+/);
	expect(
		await options
			.nth(1)
			.getByText(/Nota \d+/)
			.innerText()
	).not.toBe(fastestScore);
	await expect(page.getByRole('button', { name: 'Escolher esta rota, −30 min' })).toBeVisible();

	await options.first().click();
	await expect(options.first()).toContainText(fastestScore);

	await page.getByRole('button', { name: 'Começar rota', exact: true }).click();
	await expect(page.getByRole('radiogroup')).toBeHidden();
	await expect(page.locator('.map-route-option-label')).toHaveCount(0);
	expect(errors).toEqual([]);
});

test('keeps the single-route flow when the only alternative costs too much extra time', async ({
	page
}) => {
	const { errors } = await openPlanner(page, [fastest, { ...inland, duration: 17_000 }]);
	await expect(page.getByRole('button', { name: 'Começar rota', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Mapa', exact: true }).click();
	await expect(page.getByRole('radiogroup')).toHaveCount(0);
	expect(errors).toEqual([]);
});

test('offers the alternative on a short trip when the paths really differ', async ({ page }) => {
	const { errors } = await openPlanner(page, [
		{ ...fastest, distance: 40_000, duration: 2_400 },
		{ ...inland, distance: 44_000, duration: 2_700 }
	]);
	await expect(page.getByRole('radio')).toHaveCount(2);
	await expect(page.getByRole('radio').nth(1)).toContainText('+5 min');
	expect(errors).toEqual([]);
});

test('weather shows the curve distance beside the score on mobile', async ({ page }) => {
	const bends: LonLat[] = Array.from({ length: 176 }, (_, i) => [
		-48.8 + (i % 2) * 0.004,
		ORIGIN_LAT - i * 0.003
	]);
	const { errors } = await openPlanner(page, [osrmRoute(bends, 12000, pavedSteps)]);
	await expect(page.getByRole('button', { name: 'Começar rota', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Clima', exact: true }).click();
	const trait = page.locator('aside').getByText(/km de curvas/);
	await expect(trait).toBeVisible();
	for (const width of [390, 360, 320, 412]) {
		await page.setViewportSize({ width, height: 844 });
		await expect(trait).toBeInViewport();
		await page.locator('aside').evaluate(async (el) => {
			await Promise.all(el.parentElement!.getAnimations().map((animation) => animation.finished));
		});
		const gauge = (await page.locator('aside svg:has(circle)').first().boundingBox())!;
		const info = (await trait.boundingBox())!;
		expect(info.x).toBeGreaterThan(gauge.x + gauge.width);
		expect(info.x + info.width).toBeLessThanOrEqual(width);
		expect(info.y).toBeLessThan(gauge.y + gauge.height);
	}
	expect(errors).toEqual([]);
});

test('fuel suggestions limit routing to 12 stations and skip excessive detours', async ({
	page
}) => {
	const { errors, routeRequests } = await openPlanner(page, [fastest]);
	const stations = Array.from({ length: 80 }, (_, index) => ({
		name: 'Posto ' + index,
		lat: -28.8 + index / 1000,
		lon: COAST_LON,
		brand: index === 30 ? 'petrobras' : index === 40 ? 'shell' : null
	}));
	await page.route('**/api/fuel-stations**', (route) => route.fulfill({ json: stations }));
	let matrixPoints: string[] = [];
	await page.route('**/api/route-matrix**', (route) => {
		matrixPoints = new URL(route.request().url()).searchParams.get('coords')!.split(';');
		const distances = matrixPoints.map(() => matrixPoints.map(() => 25000));
		distances[0][1] = 50000;
		distances[0][2] += 3000;
		return route.fulfill({ json: { code: 'Ok', distances } });
	});
	await expect(page.getByRole('button', { name: 'Começar rota', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Clima', exact: true }).click();
	await page.getByRole('button', { name: 'Adicionar parada' }).click();
	await page.getByRole('button', { name: 'Sugerir postos' }).click();
	await expect.poll(() => routeRequests.length).toBe(2);
	expect(matrixPoints).toHaveLength(14);
	expect(matrixPoints.slice(2, 4)).toEqual([30, 40].map((i) => `${COAST_LON},${stations[i].lat}`));
	expect(routeRequests[1]).toContain(matrixPoints[3]);
	expect(errors).toEqual([]);
});
