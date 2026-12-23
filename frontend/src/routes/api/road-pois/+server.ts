import {
	queryRoadArea,
	roadPoiArea,
	roadPoiQuery,
	shapeRoadPois,
	queryOverpass
} from '#lib/services/external/overpass.js';
import { TtlCache } from '#lib/utils/ttlCache.js';
import { parseLatLonPath } from '#lib/server/coords.js';
import type { RequestHandler } from './$types';

const DEFAULT_RADIUS_M = 25;
const MIN_RADIUS_M = 10;
const MAX_RADIUS_M = 100;
const MAX_PATH_POINTS = 120;

const cache = new TtlCache<string>(7 * 24 * 60 * 60 * 1000, 100);

function parseRadius(url: URL): number {
	const radius = Number(url.searchParams.get('radius') ?? DEFAULT_RADIUS_M);
	if (!Number.isFinite(radius)) return DEFAULT_RADIUS_M;
	return Math.max(MIN_RADIUS_M, Math.min(MAX_RADIUS_M, Math.round(radius)));
}

export const GET: RequestHandler = async ({ url }) => {
	const area = url.searchParams.get('area');
	if (area !== null) {
		const [south, west, north, east] = area.split(',').map(Number);
		if (
			!Number.isFinite(south + west + north + east) ||
			south < -90 ||
			north > 90 ||
			west < -180 ||
			east > 180 ||
			roadPoiArea((south + north) / 2, (west + east) / 2) !== area
		)
			return new Response(null, { status: 400 });
		const cached = cache.get(area);
		if (cached) return new Response(cached, { headers: { 'Content-Type': 'application/json' } });
		const pois = await queryRoadArea(area);
		if (!pois) return new Response(null, { status: 503 });
		cache.set(area, JSON.stringify(pois));
		return Response.json(pois);
	}
	const path = parseLatLonPath(url.searchParams.get('path'), MAX_PATH_POINTS)?.flat();
	if (!path) {
		return new Response(JSON.stringify([]), {
			status: 400,
			headers: { 'Content-Type': 'application/json' }
		});
	}

	const around = `around:${parseRadius(url)},${path.join(',')}`;
	const cached = cache.get(around);
	if (cached) return new Response(cached, { headers: { 'Content-Type': 'application/json' } });

	const data = await queryOverpass(roadPoiQuery(around));
	if (!data) {
		return new Response(JSON.stringify([]), {
			headers: { 'Content-Type': 'application/json', 'X-TrackRide-Degraded': 'overpass' }
		});
	}

	const body = JSON.stringify(shapeRoadPois(data.elements));
	cache.set(around, body);
	return new Response(body, { headers: { 'Content-Type': 'application/json' } });
};
