import type { LatLng } from './routing';
import type { TollPlaza } from './external/overpass';
import { fetchTollBooths } from './gateway';
import { haversineM } from '#lib/utils/mapHelpers.js';

const ON_PATH_M = 80;
const SAME_PLAZA_M = 600;
const PATH_CHECK_STEP_M = 40;

function thinPath(path: LatLng[]): LatLng[] {
	const thinned: LatLng[] = [path[0]];
	for (const point of path) {
		if (haversineM(thinned[thinned.length - 1], point) >= PATH_CHECK_STEP_M) thinned.push(point);
	}
	return thinned;
}

export function tollPlazasOnPath(booths: TollPlaza[], path: LatLng[]): TollPlaza[] {
	if (booths.length === 0 || path.length < 2) return [];
	const thinned = thinPath(path);
	const plazas: TollPlaza[] = [];
	for (const booth of booths) {
		const position: LatLng = [booth.lat, booth.lon];
		if (!thinned.some((point) => haversineM(point, position) <= ON_PATH_M)) continue;
		const known = plazas.some(
			(plaza) => haversineM([plaza.lat, plaza.lon], position) <= SAME_PLAZA_M
		);
		if (!known) plazas.push(booth);
	}
	return plazas;
}

export async function findTollPlazas(path: LatLng[]): Promise<TollPlaza[] | null> {
	const booths = await fetchTollBooths(path);
	return booths ? tollPlazasOnPath(booths, path) : null;
}
