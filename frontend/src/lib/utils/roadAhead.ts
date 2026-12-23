import type { RoadPoi } from '#lib/services/external/overpass.js';
import type { LatLng } from '#lib/services/routing.js';
import { snapToPath } from './geoMath';
import { haversineM } from './mapHelpers';

export interface RoadPosition {
	index: number;
	point: LatLng;
	speedMs: number;
}

export interface RoadAhead {
	poi: RoadPoi;
	distanceM: number;
}

const MAX_OFFSET_M = 12;

export function nextRoadAlert(
	pois: RoadPoi[],
	path: LatLng[],
	rider: RoadPosition
): RoadAhead | null {
	if (!pois.length || !path[rider.index + 1]) return null;
	const range = Math.min(250, Math.max(75, rider.speedMs * 8));
	let start = rider.index;
	let end = start + 1;
	let behind = haversineM(path[start], rider.point);
	let ahead = haversineM(path[end], rider.point);
	while (start > 0 && behind < range) {
		behind += haversineM(path[start], path[start - 1]);
		start--;
	}
	while (end + 1 < path.length && ahead < range + MAX_OFFSET_M) {
		ahead += haversineM(path[end], path[end + 1]);
		end++;
	}
	const section = path.slice(start, end + 1);
	const offsets = [-behind];
	for (let i = 1; i < section.length; i++) {
		offsets.push(offsets[i - 1] + haversineM(section[i - 1], section[i]));
	}

	let closest: RoadAhead | null = null;
	for (const poi of pois) {
		if (poi.kind === 'traffic_signals') continue;
		const coords: LatLng = [poi.lat, poi.lon];
		if (haversineM(coords, rider.point) > range + MAX_OFFSET_M) continue;
		const snap = snapToPath(section, coords, 0, section.length);
		if (snap.distanceM > MAX_OFFSET_M) continue;
		const distanceM = offsets[snap.index] + haversineM(section[snap.index], snap.point);
		if (distanceM > 1 && distanceM <= range && (!closest || distanceM < closest.distanceM)) {
			closest = { poi, distanceM };
		}
	}
	return closest;
}
