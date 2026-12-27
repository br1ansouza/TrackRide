import type { LatLng } from '../services/routing';
import type { OsrmRouteResponse } from '../services/external/osrm';
import { haversineM } from './mapHelpers';

export interface LaneGuide {
	index: number;
	valid: boolean[];
}

export function laneGuides(route: OsrmRouteResponse['routes'][number]): LaneGuide[] {
	const guides: LaneGuide[] = [];
	const points = route.geometry.coordinates;
	let cursor = 0;
	for (const leg of route.legs) {
		for (const step of leg.steps ?? []) {
			for (const { location, lanes } of step.intersections ?? []) {
				if (!location) continue;
				// Full OSRM geometry includes junctions in travel order, even on loops.
				let i = cursor;
				while (i < points.length && (points[i][0] !== location[0] || points[i][1] !== location[1]))
					i++;
				if (i === points.length) continue;
				cursor = i;
				if (!lanes?.some((l) => l.valid) || lanes.every((l) => l.valid)) continue;
				guides.push({ index: i, valid: lanes.map((l) => l.valid) });
			}
		}
	}
	return guides;
}

export function distancesToEnd(path: LatLng[]) {
	const meters = new Array<number>(path.length).fill(0);
	for (let i = path.length - 2; i >= 0; i--)
		meters[i] = meters[i + 1] + haversineM(path[i], path[i + 1]);
	return meters;
}
