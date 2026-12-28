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

async function openApp(page: Page, inlineTiles = false) {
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
				sources: {
					...(inlineTiles
						? {
								streets: {
									type: 'vector',
									tiles: ['https://tiles.example.test/{z}/{x}/{y}.mvt'],
									minzoom: 7,
									maxzoom: 7
								}
							}
						: {}),
					credits: {
						type: 'geojson',
						attribution: 'OpenStreetMap',
						data: { type: 'FeatureCollection', features: [] }
					}
				},
				layers: [
					{ id: 'background', type: 'background', paint: { 'background-color': background } },
					{ id: 'credits', type: 'circle', source: 'credits' }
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

test('riding mode moves on tap, persists after success and rolls back after error', async ({
	page
}) => {
	const { errors } = await openApp(page);
	await page.getByRole('button', { name: 'Perfil', exact: true }).click();
	const group = page.getByRole('group', { name: 'Preferência de pilotagem' });
	const sport = group.getByRole('button', { name: 'Esportivo' });
	const calm = group.getByRole('button', { name: 'Tranquilo' });
	let resolveSave!: () => void;
	const save = new Promise<void>((resolve) => (resolveSave = resolve));
	await page.route('**/auth/profile', async (request) => {
		if (request.request().method() === 'OPTIONS')
			return request.fulfill({ status: 204, headers: cors });
		await save;
		const choice = request.request().postDataJSON().riding_preference;
		return request.fulfill({
			status: choice === 'calm' ? 422 : 200,
			json: { user: { ...user, riding_preference: choice } },
			headers: cors
		});
	});
	await sport.click();
	await expect(sport).toHaveAttribute('aria-pressed', 'true');
	await expect(group).toHaveAttribute('aria-busy', 'true');
	await expect(group.locator('.slider')).toHaveCSS('transition-property', /transform/);
	resolveSave();
	await expect(group).toHaveAttribute('aria-busy', 'false');
	await expect(sport).toHaveAttribute('aria-pressed', 'true');
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await calm.click();
	await expect(page.getByText('Não foi possível atualizar a preferência.')).toBeVisible();
	await expect(sport).toHaveAttribute('aria-pressed', 'true');
	expect(errors).toEqual([]);
});

test('one switch disables ride alerts across reloads', async ({ page }) => {
	const { errors } = await openApp(page);
	const profile = page.getByRole('button', { name: 'Perfil', exact: true });
	const toggle = page.getByRole('switch', { name: 'Alertas durante o percurso' });
	await profile.click();
	await expect(toggle).toHaveAttribute('aria-checked', 'true');
	await expect(page.getByText('Testar alertas')).toHaveCount(0);
	await toggle.click();
	await page.reload();
	await profile.click();
	await expect(toggle).toHaveAttribute('aria-checked', 'false');
	await page.getByRole('button', { name: 'Mapa', exact: true }).click();
	await page.route('**/api/road-pois**', (request) =>
		request.fulfill({ json: [{ kind: 'stop', lat: -27.0005, lon: -48.5 }] })
	);
	await page.context().grantPermissions(['geolocation']);
	await page.context().setGeolocation({ latitude: -27, longitude: -48.5, accuracy: 5 });
	await planRoute(page);
	let requests = 0;
	await page.route('**/api/forecast**', (request) => {
		requests++;
		return request.fulfill({ json: forecast });
	});
	await page.getByRole('button', { name: 'Começar rota', exact: true }).click();
	await expect(page.getByText('00:00', { exact: true })).toBeVisible();
	await expect(page.locator('.glow')).toHaveCount(0);
	expect(requests).toBe(0);
	expect(errors).toEqual([]);
});

test('a nearby sign takes priority over rain until the rider passes it', async ({ page }) => {
	await page.addInitScript(() => {
		const callbacks = new Set<PositionCallback>();
		navigator.geolocation.watchPosition = (callback) => {
			callbacks.add(callback);
			return callbacks.size;
		};
		window.addEventListener('test-gps', (event) => {
			const latitude = (event as CustomEvent<number>).detail;
			for (const callback of callbacks)
				callback({
					timestamp: Date.now(),
					coords: { latitude, longitude: -48.5, speed: 10, accuracy: 5, heading: 180 }
				} as GeolocationPosition);
		});
	});
	const { errors } = await openApp(page);
	await page.route('**/api/road-pois**', (request) =>
		request.fulfill({
			json: [
				{ kind: 'traffic_calming', isBump: true, lat: -27.0015, lon: -48.5 },
				{ kind: 'stop', lat: -27.0035, lon: -48.5 },
				{ kind: 'speed_camera', lat: -27.0055, lon: -48.5 }
			]
		})
	);
	await page.route('**/api/forecast**', (request) =>
		request.fulfill({
			json: {
				...forecast,
				list: [{ ...forecast.list[0], rain: { '3h': 4 } }]
			}
		})
	);
	await page.route('**/api/fuel-stations**', (request) => request.fulfill({ json: [] }));
	await planRoute(page);
	await page.getByRole('button', { name: 'Começar rota', exact: true }).click();
	const sendGps = (lat: number) =>
		page.evaluate((detail) => {
			window.dispatchEvent(new CustomEvent('test-gps', { detail }));
		}, lat);
	await expect(page.getByRole('button', { name: 'Encerrar rota' })).toBeVisible();
	await sendGps(-27);
	const rain = page.getByRole('button', { name: /Chuva.*km/ });
	await expect(rain).toBeVisible();
	const glow = page.locator('.glow');
	await expect(glow).toHaveCSS('animation-duration', '7s');
	await sendGps(-27.001);
	await expect(glow).toHaveCSS('animation-duration', '4s');
	await expect(rain).toBeHidden();
	await expect(page.getByText('Lombada', { exact: true })).toBeVisible();
	await expect(page.getByText('55 m', { exact: true })).toBeVisible();
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await sendGps(-27.003);
	await expect(page.getByText('Pare', { exact: true })).toBeVisible();
	await expect(glow).toHaveCSS('animation-duration', '4s');
	await sendGps(-27.005);
	await expect(page.getByText('Radar', { exact: true })).toBeVisible();
	await expect(glow).toHaveCSS('opacity', '0.48');
	await sendGps(-27.006);
	await expect(page.getByText('Lombada', { exact: true })).toBeHidden();
	await rain.click();
	await page.getByRole('button', { name: 'Dispensar' }).click();
	await expect(rain).toBeHidden();
	expect(errors).toEqual([]);
});

test('map credits start compact and can be opened and closed', async ({ page }) => {
	await openApp(page);
	const button = page.getByLabel('Créditos do mapa');
	await expect(button).toBeVisible();
	const credit = page.getByText('OpenStreetMap');
	await expect(credit).toBeHidden();
	await button.click();
	await expect(credit).toBeVisible();
	await button.click();
	await expect(credit).toBeHidden();
});

test('lane selection within 1 km and live camera threshold', async ({ page }) => {
	await page.addInitScript(() => {
		const callbacks = new Set<PositionCallback>();
		navigator.geolocation.watchPosition = (cb) => {
			callbacks.add(cb);
			return callbacks.size;
		};
		window.addEventListener('ride-fix', (event) => {
			const [latitude, kmh] = (event as CustomEvent<number[]>).detail;
			for (const cb of callbacks)
				cb({
					timestamp: Date.now(),
					coords: { latitude, longitude: -48.5, accuracy: 5, speed: kmh / 3.6, heading: 180 }
				} as GeolocationPosition);
		});
	});
	await openApp(page);
	const steps = [
		{
			distance: 280000,
			duration: 12000,
			maneuver: { location: coordinates[1], type: 'off ramp', modifier: 'slight right' },
			intersections: [
				{
					location: coordinates[1],
					lanes: [
						{ valid: false, indications: ['straight'] },
						{ valid: false, indications: ['straight'] },
						{ valid: true, indications: ['straight', 'right'] }
					]
				}
			]
		}
	];
	await page.route('**/api/route?**', (r) =>
		r.fulfill({ json: { code: 'Ok', routes: [{ ...route, legs: [{ ...route.legs[0], steps }] }] } })
	);
	await page.route('**/api/road-pois**', (r) =>
		r.fulfill({ json: [{ kind: 'speed_camera', lat: -27.043, lon: -48.5, limitKmh: 110 }] })
	);
	await planRoute(page);
	await page.getByRole('button', { name: 'Começar rota', exact: true }).click();
	await expect(page.getByText('O tempo começa quando você se mover')).toBeVisible();
	const stopButton = page.getByRole('button', { name: 'Encerrar rota' });
	for (const width of [640, 844]) {
		await page.setViewportSize({ width, height: 390 });
		const notice = await page.locator('.actions .waiting').boundingBox();
		const end = await stopButton.boundingBox();
		expect(notice!.x).toBeGreaterThanOrEqual(0);
		expect(notice!.x + notice!.width).toBeLessThan(end!.x);
		expect(end!.x + end!.width / 2).toBeCloseTo(width / 2, 1);
		expect(notice!.y + notice!.height).toBeCloseTo(end!.y + end!.height);
	}
	const before = await stopButton.boundingBox();
	const credits = page.getByLabel('Créditos do mapa');
	const box = await credits.boundingBox();
	expect(box!.y + box!.height).toBeCloseTo(390);
	await credits.click();
	await expect(page.getByText('OpenStreetMap')).toBeVisible();
	await credits.click();
	await expect(page.getByText('OpenStreetMap')).toBeHidden();
	const fix = (lat: number, kmh: number) =>
		page.evaluate(
			(detail) => {
				window.dispatchEvent(new CustomEvent('ride-fix', { detail }));
			},
			[lat, kmh]
		);
	const right = page.getByText('Saída à direita');
	await fix(-27.04, 80);
	await expect(page.locator('.waiting')).toHaveCount(0);
	expect(await stopButton.boundingBox()).toEqual(before);
	await page.evaluate(() => {
		const events: string[] = [];
		(window as any).guideAnimations = events;
		document.addEventListener('animationstart', (e) => {
			if (e.animationName.includes('trace-turn')) events.push(e.animationName);
		});
	});
	await expect(page.getByText(/Faltam .* km/)).toBeVisible();
	await expect(right).toBeHidden();
	await fix(-27.042, 80);
	await expect(right).toBeVisible();
	await expect(page.locator('.camera .glow')).toHaveCSS('opacity', '0.48');
	await expect(page.locator('.lane svg')).toHaveCount(3);
	await expect(page.locator('.lane.active')).toHaveCount(1);
	await expect.poll(() => page.evaluate(() => (window as any).guideAnimations.length)).toBe(1);
	await page.locator('.lane-reveal').evaluate(async (el) => {
		await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished));
	});
	expect(await stopButton.boundingBox()).toEqual(before);
	for (const [width, height] of [
		[844, 390],
		[640, 360],
		[360, 800]
	]) {
		await page.setViewportSize({ width, height });
		await expect
			.poll(async () => {
				const label = await page.locator('.distance-label').boundingBox();
				const rider = await page.locator('.map-rider-marker').boundingBox();
				return !!(
					label &&
					rider &&
					label.x > rider.x + rider.width / 2 &&
					Math.abs(label.y + label.height / 2 - rider.y - rider.height / 2) < 4
				);
			})
			.toBeTruthy();
		await expect(async () => {
			const board = await page.locator('.guidance').boundingBox();
			const stop = await page.getByText('Encerrar rota').boundingBox();
			const badge = await page.locator('.ride-badge').boundingBox();
			expect(board!.x + board!.width < badge!.x || board!.y + board!.height < badge!.y).toBeTruthy();
			const credit = await page.locator('.maplibregl-ctrl-attrib-button').boundingBox();
			if (credit)
				expect(
					credit.x + credit.width <= board!.x ||
						credit.y + credit.height <= board!.y ||
						credit.y >= board!.y + board!.height
				).toBeTruthy();
			expect(board!.x).toBeGreaterThanOrEqual(0);
			expect(board!.x + board!.width < stop!.x || board!.y + board!.height < stop!.y).toBeTruthy();
		}).toPass({ timeout: 3000 });
	}
	await fix(-27.0421, 110);
	await expect(page.locator('.camera .glow')).toHaveCSS('opacity', '1');
	expect(await page.evaluate(() => (window as any).guideAnimations.length)).toBe(1);
	await fix(-27.051, 90);
	await expect(right).toBeHidden();
	await expect(page.locator('.camera')).toHaveCount(0);
});

test('inline vector tiles download by default, manual preference persists and retries without a popup', async ({
	page
}) => {
	let failures = false,
		requests = 0;
	await page.route('https://tiles.example.test/**', (r) => {
		requests++;
		return r.fulfill({ status: failures ? 503 : 204, headers: cors });
	});
	await openApp(page, true);
	const profile = page.getByRole('button', { name: 'Perfil', exact: true });
	const toggle = page.getByRole('switch', { name: 'Baixar mapa automaticamente' });
	const manual = page.getByRole('button', { name: /Baixar mapa offline/ });
	const weather = page.getByRole('button', { name: 'Clima', exact: true });
	await profile.click();
	await expect(toggle).toHaveAttribute('aria-checked', 'true');
	await expect(page.getByText(/O traçado da rota já fica salvo/)).toBeVisible();
	await page.getByRole('button', { name: 'Mapa', exact: true }).click();
	await planRoute(page);
	await weather.click();
	await expect(manual).toHaveCount(0);
	await expect.poll(() => requests).toBeGreaterThan(8);
	await profile.click();
	await toggle.click();
	await page.reload();
	await profile.click();
	await expect(toggle).toHaveAttribute('aria-checked', 'false');
	await page.getByRole('button', { name: 'Mapa', exact: true }).click();
	await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const r = indexedDB.open('trackride');
			r.onsuccess = () => resolve(r.result);
		});
		const t = db.transaction('tiles', 'readwrite');
		t.objectStore('tiles').clear();
		await new Promise((resolve) => (t.oncomplete = resolve));
		db.close();
	});
	failures = true;
	await planRoute(page);
	await weather.click();
	await manual.click();
	await expect(page.getByText('Tentar baixar mapa novamente')).toBeVisible();
	await expect(page.getByText('Falha no download')).toHaveCount(0);
	failures = false;
	await page.getByText('Tentar baixar mapa novamente').click();
	await expect(page.getByText('Mapa offline salvo')).toBeVisible();
});
