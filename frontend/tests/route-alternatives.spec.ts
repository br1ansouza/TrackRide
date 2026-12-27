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

async function openPlanner(page: Page, routes: object[], extraResponses: (object | null)[] = []) {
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
	await page.route('**/api/route?**', async (route) => {
		routeRequests.push(route.request().url());
		const extra = routeRequests.length > 1 ? await extraResponses.shift() : undefined;
		if (extra === null) return route.fulfill({ status: 502 });
		return route.fulfill({ json: { code: 'Ok', routes: extra ? [extra] : routes } });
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
	const beforeSuggestions = routeRequests.length;
	await page.getByRole('button', { name: 'Sugerir postos' }).click();
	await expect.poll(() => routeRequests.length).toBe(beforeSuggestions + 1);
	expect(matrixPoints).toHaveLength(14);
	expect(matrixPoints.slice(2, 4)).toEqual([30, 40].map((i) => `${COAST_LON},${stations[i].lat}`));
	expect(routeRequests.at(-1)).toContain(matrixPoints[3]);
	expect(errors).toEqual([]);
});

const shallowBend = osrmRoute(path(-48.3), 12_000, pavedSteps);
const highwayProbe = osrmRoute(path(-48.8), 7000, [
	{ ref: 'PR-419', distance: 15000, duration: 900, geometry: { coordinates: [[-48.8, -28.25]] } }
]);

test('finds a second highway across a shallow bend without adding a user stop', async ({
	page
}) => {
	const coords = path(-48.8);
	const via = {
		...osrmRoute(coords, 13_800, pavedSteps),
		legs: [
			osrmRoute(coords.slice(0, 26), 6900, pavedSteps).legs[0],
			osrmRoute(coords.slice(25), 6900, pavedSteps).legs[0]
		]
	};
	let release!: (response: object) => void;
	const delayed = new Promise<object>((resolve) => {
		release = resolve;
	});
	const { routeRequests, errors } = await openPlanner(page, [shallowBend], [highwayProbe, delayed]);
	await expect(page.getByRole('button', { name: 'Começar rota', exact: true })).toBeVisible();
	await expect(page.locator('.map-route-option-label')).toHaveCount(0);
	release(via);
	const options = page.getByRole('radio');
	await expect(options).toHaveCount(2);
	await expect(options.first()).toHaveAttribute('aria-checked', 'true');
	await expect(page.locator('.map-route-option-label')).toBeVisible();
	expect(routeRequests).toHaveLength(3);
	const probe = new URL(routeRequests[1]).searchParams.get('coords')!;
	expect(Number(probe.split(',')[0])).toBeLessThan(COAST_LON);
	expect(new URL(routeRequests[2]).searchParams.get('coords')).toBe(
		'-48.5,-27;-48.8,-28.25;-48.5,-29.5'
	);
	await options.last().click();
	await expect(options.last()).toHaveAttribute('aria-checked', 'true');
	expect(routeRequests).toHaveLength(3);
	expect(errors).toEqual([]);
});

test('keeps the original trip if the extra highway request fails', async ({ page }) => {
	const { routeRequests, errors } = await openPlanner(page, [shallowBend], [highwayProbe, null]);
	await expect(page.getByRole('button', { name: 'Começar rota', exact: true })).toBeVisible();
	await expect(page.getByRole('radiogroup')).toHaveCount(0);
	await expect.poll(() => routeRequests.length).toBe(3);
	expect(errors).toEqual([]);
});

test('tries both sides of a straight road, keeps stops and skips short trips', async ({ page }) => {
	const requests: string[] = [];
	const primary = {
		...fastest,
		distance: 100_000,
		legs: [
			{ distance: 20_000, annotation: { distance: Array(10).fill(2000) } },
			{ distance: 80_000, annotation: { distance: Array(40).fill(2000) } }
		]
	};
	const responses = [
		primary,
		fastest,
		osrmRoute(path(-48.6), 2000, [
			{ ref: 'SC-1', distance: 7000, duration: 400, geometry: { coordinates: [[-48.6, -28.5]] } }
		]),
		{ ...inland, distance: 110_000, legs: [{}, {}, {}] },
		{ ...fastest, distance: 12_000 }
	];
	await page.route('**/api/route?**', async (route) => {
		requests.push(new URL(route.request().url()).searchParams.get('coords')!);
		return route.fulfill({ json: { code: 'Ok', routes: [responses.shift()] } });
	});
	await page.goto('/login');
	const counts = await page.evaluate(async () => {
		const { fetchRoutes } = await import('/src/lib/services/routing.ts');
		const long = await fetchRoutes([-27, -48.5], [-29.5, -48.5], [[-27.5, -48.5]]);
		const alternatives = await long.additional;
		const short = await fetchRoutes([-27, -48.5], [-27.1, -48.5]);
		return [alternatives.length, short.options.length];
	});
	expect(counts).toEqual([2, 1]);
	expect(requests).toHaveLength(5);
	expect(Number(requests[1].split(',')[0])).toBeGreaterThan(COAST_LON);
	expect(Number(requests[2].split(',')[0])).toBeLessThan(COAST_LON);
	expect(requests[3]).toBe('-48.5,-27;-48.5,-27.5;-48.6,-28.5;-48.5,-29.5');
});

test('starting navigation cancels the pending alternative', async ({ page }) => {
	let release!: (response: object) => void;
	const delayed = new Promise<object>((resolve) => {
		release = resolve;
	});
	const cancelled = page.waitForEvent('requestfailed', (request) =>
		request.url().includes('/api/route?')
	);
	const { routeRequests, errors } = await openPlanner(page, [shallowBend], [delayed]);
	await expect.poll(() => routeRequests.length).toBe(2);
	await page.getByRole('button', { name: 'Começar rota', exact: true }).click();
	await cancelled;
	release(highwayProbe);
	await expect(page.locator('.map-route-option-label')).toHaveCount(0);
	await expect(page.getByRole('radiogroup')).toHaveCount(0);
	expect(errors).toEqual([]);
});
