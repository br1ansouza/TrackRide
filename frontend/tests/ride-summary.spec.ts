import { test, expect } from '@playwright/test';

import tolls from '../src/lib/assets/tolls.json' with { type: 'json' };

const [lat, lon] = tolls.points[0];
const user = { id: 7, name: 'Teste', email: 'test@example.test', riding_preference: 'mixed' };
const cors = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Headers': '*',
	'Access-Control-Allow-Methods': '*'
};
const startedAt = Date.UTC(2026, 10, 20, 12, 0);
const ride = {
	id: 42,
	client_id: '2b1f0c4e-6c1d-4f0a-9d53-0c3b7a1f9e10',
	name: 'Origem → Destino',
	origin_name: 'Origem',
	destination_name: 'Destino',
	origin_coords: [-48.5, -27.5],
	destination_coords: [-48.6, -28.3],
	path_coords: null,
	distance_km: 117.6,
	duration_minutes: 90,
	score: 80,
	public: false,
	completed: true,
	ride_stats: {
		started_at: startedAt,
		ended_at: startedAt + 90 * 60_000,
		moving_minutes: 75,
		stopped_minutes: 15,
		average_moving_kmh: 94,
		max_speed_kmh: 108,
		stops: [
			{
				started_at: startedAt + 30 * 60_000,
				duration_minutes: 12,
				distance_km: 41.6,
				lat: -27.9,
				lon: -48.6
			}
		],
		planned: { distance_km: 118, minutes: 82 },
		weather: { min_temp: 18, max_temp: 22, rainy_stretches: 1 }
	},
	stops: [],
	created_at: new Date(startedAt).toISOString(),
	updated_at: new Date(startedAt).toISOString()
};

test('a recorded trip reopens its saved summary from the history', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.route('**/up', (route) => route.fulfill({ body: 'ok', headers: cors }));
	await page.route('**/api/v1/**', (route) => {
		const url = route.request().url();
		if (route.request().method() === 'OPTIONS')
			return route.fulfill({ status: 204, headers: cors });
		if (url.endsWith('/auth/me')) return route.fulfill({ json: { user }, headers: cors });
		if (url.endsWith('/routes/42'))
			return route.fulfill({
				json: {
					route: {
						...ride,
						path_coords: [
							[-48.5, -27.5],
							[lon, lat - 0.0005],
							[lon, lat],
							[-48.6, -28.3]
						]
					}
				},
				headers: cors
			});
		return route.fulfill({ json: { routes: [ride], total: 1 }, headers: cors });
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
	await page.goto('/login');
	await page.evaluate((storedUser) => {
		localStorage.setItem('trackride:token', 'test-token');
		localStorage.setItem('trackride:user', JSON.stringify(storedUser));
	}, user);
	await page.goto('/');
	await page.getByRole('button', { name: 'Perfil', exact: true }).click();
	await page.getByText('Histórico de viagens').first().click();
	await page.getByRole('button', { name: 'Ver resumo da viagem', exact: true }).click();

	const summary = page.getByRole('dialog', { name: 'Viagem encerrada' });
	await expect(summary).toBeVisible();
	await expect(summary.getByText('Pedágios identificados')).toBeVisible();
	await expect(summary.getByText('117.6')).toBeVisible();
	await expect(summary.getByText('94', { exact: true })).toBeVisible();
	await expect(summary.getByText('108 km/h')).toBeVisible();
	await expect(summary.getByText('km 41.6', { exact: false })).toBeVisible();
	await expect(summary.getByText('chuva em 1 trecho', { exact: false })).toBeVisible();
	await expect(summary.getByText('118 km em 1h 22min', { exact: false })).toBeVisible();
	await summary.getByRole('button', { name: 'Fechar resumo' }).click();
	await expect(summary).toBeHidden();
	expect(errors).toEqual([]);
});
