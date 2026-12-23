import type { RoadPoi } from '#lib/services/external/overpass.js';
import type { LatLng } from '#lib/services/routing.js';

const RADIUS_M = 25;
const LAT_M = 111320;

// Reject distant segments once per cell, then project onto each nearby
// segment. Sampling every few hundred metres cuts across street corners.
export function roadPoisOnRoute(pois: RoadPoi[], path: LatLng[], area: string): RoadPoi[] {
	const [south, west, north, east] = area.split(',').map(Number);
	const lonM = LAT_M * Math.cos(((north + south) * Math.PI) / 360);
	const dy = RADIUS_M / LAT_M;
	const dx = RADIUS_M / lonM;
	const segments: number[] = [];
	for (let i = 1; i < path.length; i++) {
		const a = path[i - 1],
			b = path[i];
		if (
			Math.min(a[0], b[0]) > north + dy ||
			Math.max(a[0], b[0]) < south - dy ||
			Math.min(a[1], b[1]) > east + dx ||
			Math.max(a[1], b[1]) < west - dx
		)
			continue;
		segments.push(i);
	}
	return pois.filter(({ lat, lon }) =>
		segments.some((i) => {
			const a = path[i - 1],
				b = path[i];
			if (
				lat < Math.min(a[0], b[0]) - dy ||
				lat > Math.max(a[0], b[0]) + dy ||
				lon < Math.min(a[1], b[1]) - dx ||
				lon > Math.max(a[1], b[1]) + dx
			)
				return false;
			const x = (lon - a[1]) * lonM,
				y = (lat - a[0]) * LAT_M;
			const vx = (b[1] - a[1]) * lonM,
				vy = (b[0] - a[0]) * LAT_M;
			const lenSq = vx * vx + vy * vy;
			const t = lenSq ? Math.min(1, Math.max(0, (x * vx + y * vy) / lenSq)) : 0;
			return (x - t * vx) ** 2 + (y - t * vy) ** 2 <= RADIUS_M ** 2;
		})
	);
}
