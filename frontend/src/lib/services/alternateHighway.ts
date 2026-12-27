import type { LatLng } from './routing';
import type { OsrmRouteResponse } from './external/osrm';
import { haversineM } from '#lib/utils/mapHelpers.js';

// Search the longest section between mandatory stops. OSRM annotations have
// one distance per geometry segment, so adjacent legs share their endpoint.
export function searchLeg(route: OsrmRouteResponse['routes'][number]) {
	let index = 0;
	let start = 0;
	let longest = 0;
	let cursor = 0;
	for (const [i, leg] of route.legs.entries()) {
		const segments = leg.annotation?.distance ?? [];
		const distance = leg.distance ?? segments.reduce((sum, m) => sum + m, 0);
		if (distance > longest) {
			index = i;
			start = cursor;
			longest = distance;
		}
		cursor += segments.length;
	}
	const path = route.geometry.coordinates;
	if (route.legs.length > 1 && cursor !== path.length - 1) return null;
	const count = route.legs[index]?.annotation?.distance?.length ?? path.length - 1;
	const coords = path.slice(start, start + count + 1).map(([lon, lat]): LatLng => [lat, lon]);
	return { index, coords, distance: route.legs.length === 1 ? route.distance : longest };
}

export function highwaySearchPoints(coords: LatLng[], distance: number): LatLng[] {
	if (coords.length < 2) return [];
	const start = coords[0];
	const end = coords[coords.length - 1];
	const scale = Math.cos(((start[0] + end[0]) * Math.PI) / 360);
	const dy = end[0] - start[0];
	const dx = (end[1] - start[1]) * scale;
	const length = Math.hypot(dx, dy);
	if (!length || Math.abs(end[1] - start[1]) > 180) return [];

	// On straight roads try both sides of the midpoint. On winding roads
	// search towards the direct line first, across the largest bend.
	const offset = Math.min(50_000, distance * 0.16);
	let widest = 0;
	let center: LatLng = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
	let direction: LatLng = [dx / length / 111_000, -dy / length / scale / 111_000];
	for (const point of coords) {
		const t = ((point[0] - start[0]) * dy + (point[1] - start[1]) * scale * dx) / (length * length);
		if (t < 0.2 || t > 0.8) continue;
		const projection: LatLng = [start[0] + dy * t, start[1] + (end[1] - start[1]) * t];
		const gap = haversineM(point, projection);
		if (gap > Math.max(widest, offset * 0.1)) {
			center = point;
			direction = [(projection[0] - point[0]) / gap, (projection[1] - point[1]) / gap];
			widest = gap;
		}
	}
	const offsets = [Math.max(offset, widest), widest > offset ? widest / 2 : -offset];
	return offsets
		.map((m): LatLng => [center[0] + direction[0] * m, center[1] + direction[1] * m])
		.filter(([lat, lon]) => Math.abs(lat) <= 90 && Math.abs(lon) <= 180);
}

// Never route through the projection itself. It may fall on a dead end,
// an unpaved access road or even outside the road network.
export function highwayAnchor(
	probe: OsrmRouteResponse,
	target: LatLng,
	legDistance: number
): LatLng | null {
	let best: LatLng | null = null;
	let nearest = Math.min(40_000, legDistance * 0.14);
	for (const step of probe.routes[0]?.legs[0]?.steps ?? []) {
		const points = step.geometry?.coordinates;
		if (
			!points?.length ||
			!step.ref ||
			step.distance < Math.min(10_000, legDistance * 0.05) ||
			step.duration <= 0 ||
			(step.distance * 3.6) / step.duration < 50
		)
			continue;
		const [lon, lat] = points[Math.floor(points.length / 2)];
		const point: LatLng = [lat, lon];
		const distance = haversineM(target, point);
		if (distance < nearest) {
			best = point;
			nearest = distance;
		}
	}
	return best;
}
