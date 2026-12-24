import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { brandLabel, detectBrand, sellsLiquidFuel } from '../frontend/src/lib/services/fuelBrands.ts';

const root = new URL('../frontend/static/fuel/', import.meta.url);
const degrees = 3;
const tiles = new Map();
let count = 0;
let timestamp;
let complete = false;

for await (const line of createInterface({ input: process.stdin })) {
	const row = JSON.parse(line);
	if (row.timestamp) {
		timestamp = new Date(row.timestamp).toISOString();
		continue;
	}
	if (row.complete) {
		complete = true;
		continue;
	}
	const { tags, lat, lon } = row;
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('Coordenada inválida');
	if (!sellsLiquidFuel(tags) || ['private', 'no'].includes(tags.access)) continue;
	const brand = detectBrand(tags);
	const name = tags.name?.trim() || tags.brand?.trim() ||
		(brand ? brandLabel(brand) : 'Posto de combustível');
	const key = Math.floor(lat / degrees) + '_' + Math.floor(lon / degrees);
	if (!tiles.has(key)) tiles.set(key, []);
	tiles.get(key).push({ name, lat, lon, brand });
	count++;
}

if (!timestamp || !complete || count < 10000) throw new Error('Extrato nacional incompleto');
await mkdir(root, { recursive: true });
const keys = [...tiles.keys()].sort();
for (const key of keys) {
	const rows = tiles.get(key).sort((a, b) => a.lat - b.lat || a.lon - b.lon);
	const contents = '[\n' + rows.map(row => JSON.stringify(row)).join(',\n') + '\n]\n';
	await writeFile(new URL(key + '.json', root), contents);
}
for (const file of await readdir(root)) {
	if (/^-?\d+_-?\d+\.json$/.test(file) && !tiles.has(file.slice(0, -5))) {
		await unlink(new URL(file, root));
	}
}
const manifest = {
	timestamp, degrees, count, keys,
	source: 'https://download.geofabrik.de/south-america/brazil.html',
	attribution: '© OpenStreetMap contributors',
	license: 'https://opendatacommons.org/licenses/odbl/1-0/'
};
await writeFile(new URL('../../src/lib/assets/fuel-manifest.json', root), JSON.stringify(manifest, null, 2) + '\n');
console.log(timestamp, count, 'postos em', keys.length, 'arquivos');
