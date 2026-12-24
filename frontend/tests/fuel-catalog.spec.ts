import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { FuelStation } from '../src/lib/services/fuelCatalog';
import manifest from '../src/lib/assets/fuel-manifest.json' with { type: 'json' };

const tiles = manifest.keys.map((key) => ({
	key,
	rows: JSON.parse(readFileSync(`static/fuel/${key}.json`, 'utf8')) as FuelStation[]
}));
const catalog = tiles.flatMap(({ rows }) => rows);

test('catalog covers Brazil and each file is sorted by latitude', () => {
	expect(catalog.length).toBe(manifest.count);
	expect(catalog.length).toBeGreaterThan(10000);
	for (const { key, rows } of tiles) {
		expect(rows.length).toBeGreaterThan(0);
		for (const [index, { lat, lon, name }] of rows.entries()) {
			const expected = [lat, lon].map((coord) => Math.floor(coord / manifest.degrees)).join('_');
			if (!name || expected !== key || (index > 0 && lat < rows[index - 1].lat))
				throw new Error(`Registro inválido em ${key}`);
		}
	}
});

test('fuel endpoint serves the local catalog including stations across a tile edge', async ({
	request
}) => {
	for (const [lat, lon] of [
		[-28.026, -48.631],
		[-27, -48.63],
		[-23.55, -46.63]
	]) {
		const dy = 10000 / 111320;
		const dx = dy / Math.cos((lat * Math.PI) / 180);
		const round = (value: number) => Number(value.toFixed(5));
		const expected = catalog.filter(
			(point) =>
				point.lat >= round(lat - dy) &&
				point.lat <= round(lat + dy) &&
				point.lon >= round(lon - dx) &&
				point.lon <= round(lon + dx)
		);
		expect(expected.length).toBeGreaterThan(0);
		const response = await request.get(`/api/fuel-stations?lat=${lat}&lon=${lon}&radius=10000`);
		expect(response.status()).toBe(200);
		expect(response.headers()['x-trackride-source']).toBe('trackride-osm');
		const keys = (rows: FuelStation[]) => rows.map((row) => JSON.stringify(row)).sort();
		expect(keys(await response.json())).toEqual(keys(expected));
	}
});

test('path requests work and malformed coordinates are not treated as empty areas', async ({
	request
}) => {
	const path = await request.get('/api/fuel-stations?path=-28.03,-48.63;-28.01,-48.62&radius=5000');
	expect(path.status()).toBe(200);
	expect((await path.json()).length).toBeGreaterThan(0);
	const invalid = await request.get('/api/fuel-stations?lat=99&lon=0');
	expect(invalid.status()).toBe(400);
	const empty = await request.get('/api/fuel-stations?lat=90&lon=0');
	expect(await empty.json()).toEqual([]);
});
