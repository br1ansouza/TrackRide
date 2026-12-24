import manifest from '#lib/assets/fuel-manifest.json';
import type { FuelBrandKey } from './fuelBrands';

export interface FuelStation {
	name: string;
	lat: number;
	lon: number;
	brand: FuelBrandKey | null;
}

const METERS_PER_LATITUDE_DEGREE = 111_320;

export function fuelBounds(lat: number, lon: number, radiusM: number): string {
	return fuelPathBounds([[lat, lon]], radiusM);
}

export function fuelPathBounds(path: [number, number][], paddingM: number): string {
	const latitudes = path.map(([lat]) => lat);
	const longitudes = path.map(([, lon]) => lon);
	const minLat = Math.min(...latitudes);
	const maxLat = Math.max(...latitudes);
	const minLon = Math.min(...longitudes);
	const maxLon = Math.max(...longitudes);
	const centerLat = (minLat + maxLat) / 2;
	const latDelta = paddingM / METERS_PER_LATITUDE_DEGREE;
	const lonDelta =
		paddingM / (METERS_PER_LATITUDE_DEGREE * Math.max(0.1, Math.cos((centerLat * Math.PI) / 180)));

	return [minLat - latDelta, minLon - lonDelta, maxLat + latDelta, maxLon + lonDelta]
		.map((value) => value.toFixed(5))
		.join(',');
}

const available = new Set(manifest.keys);
const loaded = new Map<string, FuelStation[]>();
const MAX_TILES = 8;

async function loadTile(key: string, request: typeof fetch): Promise<FuelStation[]> {
	const cached = loaded.get(key);
	if (cached) return cached;

	const response = await request(`/fuel/${key}.json`, { signal: AbortSignal.timeout(5000) });
	if (!response.ok) throw new Error('Falha ao carregar postos');
	const rows: FuelStation[] = await response.json();
	if (!Array.isArray(rows) || !rows.length) throw new Error('Catálogo de postos inválido');
	if (loaded.size >= MAX_TILES) {
		const first = loaded.keys().next().value;
		if (first) loaded.delete(first);
	}
	loaded.set(key, rows);
	return rows;
}

export async function stationsInBounds(
	bounds: string,
	request: typeof fetch
): Promise<FuelStation[]> {
	const [south, west, north, east] = bounds.split(',').map(Number);
	const cell = (coordinate: number) => Math.floor(coordinate / manifest.degrees);
	const tiles: Promise<FuelStation[]>[] = [];
	for (let y = cell(south); y <= cell(north); y++) {
		for (let x = cell(west); x <= cell(east); x++) {
			const key = `${y}_${x}`;
			if (available.has(key)) tiles.push(loadTile(key, request));
		}
	}
	const stations: FuelStation[] = [];
	for (const tile of await Promise.all(tiles)) {
		for (const station of tile) {
			if (station.lat < south) continue;
			if (station.lat > north) break;
			if (station.lon >= west && station.lon <= east) stations.push(station);
		}
	}
	return stations;
}
