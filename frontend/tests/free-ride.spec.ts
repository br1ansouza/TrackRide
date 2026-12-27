import { test, expect, type Page } from '@playwright/test';
import { tollPassages } from '../src/lib/services/rideTolls';
import { RideStatsRecorder } from '../src/lib/services/rideStats';
import tolls from '../src/lib/assets/tolls.json' with { type: 'json' };

const user = { id: 12, name: 'Piloto', email: 'teste@example.test', riding_preference: 'mixed' };
const cors = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Methods': '*',
	'Access-Control-Allow-Headers': '*'
};

async function start(page: Page) {
	const recorded: any[] = [];
	await page.route('**/up', (r) => r.fulfill({ body: 'ok', headers: cors }));
	await page.route('**/api/v1/**', (r) => {
		const request = r.request();
		if (request.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
		if (request.method() === 'POST') recorded.push(request.postDataJSON());
		return r.fulfill({
			headers: cors,
			json: { user, route: { ...recorded.at(-1), id: 81 }, routes: [], total: 0 }
		});
	});
	await page.route('**/api/geocode/reverse**', (r) =>
		r.fulfill({ json: { city: 'Florianópolis', district: 'Centro' } })
	);
	await page.route('**/api/road-pois**', (r) => r.fulfill({ json: [] }));
	await page.route('https://basemaps.cartocdn.com/**', (r) =>
		r.fulfill({ headers: cors, json: { version: 8, sources: {}, layers: [] } })
	);
	await page.addInitScript((user) => {
		localStorage.setItem('trackride:token', 'test-token');
		localStorage.setItem('trackride:user', JSON.stringify(user));
		const callbacks = new Map<number, PositionCallback>();
		let next = 0;
		navigator.geolocation.watchPosition = (cb) => {
			callbacks.set(++next, cb);
			return next;
		};
		navigator.geolocation.clearWatch = (id) => {
			callbacks.delete(id);
		};
		let time = Date.now();
		Date.now = () => time;
		(window as any).send = (seconds: number, lat: number, speed: number) => {
			time += seconds * 1000;
			for (const cb of callbacks.values())
				cb({
					timestamp: time,
					coords: { latitude: lat, longitude: -48.55, accuracy: 4, speed, heading: 0 }
				} as GeolocationPosition);
		};
		(window as any).watchers = callbacks;
	}, user);
	await page.goto('/');
	const record = page.getByRole('button', { name: 'Gravar pilotagem' });
	await expect(record).toBeVisible();
	const position = await record.boundingBox();
	const compass = await page.locator('[title="Explorar rotas próximas"]').boundingBox();
	expect(position?.x).toBe(compass?.x);
	expect(position?.width).toBe(compass?.width);
	expect(position!.y + position!.height).toBeLessThan(compass!.y);
	await page.getByRole('button', { name: 'Buscar', exact: true }).click();
	await expect(record).toBeHidden();
	await page.getByRole('button', { name: 'Buscar', exact: true }).click();
	await record.click();
	await expect(record).toBeHidden();
	await page.waitForFunction(() => (window as any).watchers.size >= 2);
	await page.evaluate(() => {
		const send = (window as any).send;
		send(0, -27.59, 0);
		send(420, -27.59, 0);
		for (let i = 0; i <= 12; i++) send(5, -27.59 + i * 0.0005, 11);
		for (let i = 0; i < 25; i++) send(60, -27.584, 0);
	});
	await expect(page.getByRole('alertdialog')).toBeVisible();
	return recorded;
}

test('free ride excludes warmup, ends at arrival and saves an image directly', async ({ page }) => {
	const recorded = await start(page);
	await page.evaluate(() => {
		for (let i = 0; i < 5; i++) (window as any).send(60, -27.584, 0);
	});
	await expect(page.getByText('Passeio em Florianópolis', { exact: true })).toBeVisible();
	await expect.poll(() => recorded.length).toBe(1);
	await expect(page.getByText('Pedágios identificados')).toHaveCount(0);
	const ride = recorded[0];
	expect(ride.public).toBeFalsy();
	expect(ride.completed).toBe(true);
	expect(ride.ride_stats.ended_at - ride.ride_stats.started_at).toBe(60000);
	expect(ride.ride_stats.stopped_minutes).toBe(0);
	expect(ride.ride_stats.stops).toEqual([]);
	await page.getByRole('button', { name: 'Renomear' }).click();
	await page.getByRole('textbox', { name: 'Nome da viagem' }).fill('Volta na ilha');
	await page.getByText('Salvar nome', { exact: true }).click();
	await expect(page.getByText('Volta na ilha')).toBeVisible();
	const download = page.waitForEvent('download');
	await page.getByText('Salvar imagem', { exact: true }).click();
	expect((await download).suggestedFilename()).toBe('TrackRide.png');
	await page.getByText('Personalizar imagem').click();
	const preview = page.getByRole('img', { name: /Prévia/ });
	const full = await preview.getAttribute('src');
	expect(full).toMatch(/^data:image\/png/);
	await page.getByLabel('Título e traçado').uncheck();
	expect(await preview.getAttribute('src')).not.toBe(full);
	await page.getByText('Voltar ao resumo').click();
	await page.getByText('Fechar resumo').click();
	await expect(page.getByRole('button', { name: 'Gravar pilotagem' })).toBeVisible();
});

test('continuing a pause preserves the stop and rearms the next arrival', async ({ page }) => {
	const recorded = await start(page);
	await page.getByRole('button', { name: 'Continuar gravando' }).click();
	await page.evaluate(() => {
		const send = (window as any).send;
		for (let i = 0; i < 20; i++) send(60, -27.584, 0);
	});
	await expect(page.getByRole('alertdialog')).toBeHidden();
	await page.evaluate(() => {
		const send = (window as any).send;
		send(5, -27.5835, 11);
		for (let i = 0; i < 25; i++) send(60, -27.5835, 0);
	});
	await page.getByText('Encerrar agora').click();
	await expect.poll(() => recorded.length).toBe(1);
	expect(recorded[0].ride_stats.stops).toHaveLength(1);
	expect(recorded[0].ride_stats.stopped_minutes).toBe(45);
});

test('stale GPS cannot finish a ride', () => {
	const stats = new RideStatsRecorder(0);
	stats.record(1000, [0, 0], 10, 10);
	stats.record(2000, [0, 0], 0, 10);
	expect(stats.idleAction(1801000)).toBeNull();
	stats.record(1801000, [0, 0], 0, 10);
	expect(stats.idleAction(1801000)).toBeNull();
});

test('toll passages exclude large jumps and group neighbouring booths', () => {
	const [lat, lon] = tolls.points[0];
	expect(tollPassages([lon, lat - 0.0005, lon, lat, lon, lat + 0.0005])).toHaveLength(1);
	expect(tollPassages([lon, lat - 0.03, lon, lat + 0.03])).toEqual([]);
});

test('a checkpoint survives reload and can be saved exactly once', async ({ page }) => {
	const recorded = await start(page);
	await page.reload();
	await expect(page.getByText('Pilotagem interrompida')).toBeVisible();
	await page.getByText('Encerrar agora').click();
	await expect.poll(() => recorded.length).toBe(1);
	expect(recorded[0].ride_stats.stopped_minutes).toBe(0);
	await expect(page.getByText('Fechar resumo')).toBeEnabled();
	await page.reload();
	await expect(page.getByRole('button', { name: 'Gravar pilotagem' })).toBeVisible();
	expect(recorded).toHaveLength(1);
});

test('movement cancels the warning and a manual finish saves a private trip offline', async ({
	page,
	context
}) => {
	const recorded = await start(page);
	await page.evaluate(() => (window as any).send(5, -27.5835, 11));
	await expect(page.getByRole('alertdialog')).toBeHidden();
	await context.setOffline(true);
	await page.getByText('Encerrar pilotagem').click();
	await expect(page.getByText(/Salvo no aparelho · aguardando/)).toBeVisible();
	await page.getByRole('button', { name: 'Renomear' }).click();
	await page.getByRole('textbox', { name: 'Nome da viagem' }).fill('Passeio offline');
	await page.getByText('Salvar nome', { exact: true }).click();
	await expect(page.getByText('Passeio offline')).toBeVisible();
	expect(recorded).toHaveLength(0);
	await page.getByText('Fechar resumo').click();
	await page.getByRole('button', { name: 'Perfil', exact: true }).click();
	await page.getByText('Histórico de viagens').first().click();
	await page.getByRole('button', { name: /Passeio offline/ }).click();
	await expect(page.getByRole('dialog').getByText('Passeio offline')).toBeVisible();
	await context.setOffline(false);
	await expect.poll(() => recorded.length).toBe(1);
	expect(recorded[0].name).toBe('Passeio offline');
	expect(recorded[0].ride_stats.stopped_minutes).toBe(25);
});
