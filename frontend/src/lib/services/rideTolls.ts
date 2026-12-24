import data from '#lib/assets/tolls.json' with { type: 'json' };
import type { LatLng } from './routing';
import { haversineM } from '../utils/mapHelpers';
import { snapToPath } from '../utils/geoMath';

const cells = new Map<string, LatLng[]>();
function cell(coord: number) {
	return Math.floor(coord * 10);
}
for (const [lat, lon] of data.points) {
	const key = cell(lat) + ',' + cell(lon);
	const points = cells.get(key) ?? [];
	points.push([lat, lon]);
	cells.set(key, points);
}

export function tollPassages(path: number[]) {
	const passages: number[] = [];
	let distance = 0;
	let last = -Infinity;
	for (let i = 2; i + 1 < path.length; i += 2) {
		const a: LatLng = [path[i - 1], path[i - 2]],
			b: LatLng = [path[i + 1], path[i]];
		const length = haversineM(a, b);
		distance += length;
		if (length > 200 || distance - last < 350) continue;
		for (let y = cell(b[0] - 0.003); y <= cell(b[0] + 0.003); y++) {
			for (let x = cell(b[1] - 0.003); x <= cell(b[1] + 0.003); x++) {
				const points = cells.get(y + ',' + x);
				if (points?.some((p) => snapToPath([a, b], p).distanceM <= 28) && distance - last >= 350) {
					passages.push(Math.round(distance / 100) / 10);
					last = distance;
				}
			}
		}
	}
	return passages;
}
