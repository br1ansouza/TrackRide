import {
	roadPoiQuery,
	shapeRoadPois,
	tollBoothQuery,
	shapeTollBooths,
	fuelPathBounds,
	queryOverpass
} from '#lib/services/external/overpass.js';
import { TtlCache } from '#lib/utils/ttlCache.js';
import type { RequestHandler } from './$types';

const DEFAULT_RADIUS_M = 25;
const MIN_RADIUS_M = 10;
const MAX_RADIUS_M = 100;
const MAX_PATH_POINTS = 120;

const TOLL_BOUNDS_PADDING_M = 500;

function toPairs(flat: number[]): [number, number][] {
	const pairs: [number, number][] = [];
	for (let index = 0; index < flat.length; index += 2) pairs.push([flat[index], flat[index + 1]]);
	return pairs;
}

const cache = new TtlCache<string>(7 * 24 * 60 * 60 * 1000, 100);

function parseRadius(url: URL): number {
	const radius = Number(url.searchParams.get('radius') ?? DEFAULT_RADIUS_M);
	if (!Number.isFinite(radius)) return DEFAULT_RADIUS_M;
	return Math.max(MIN_RADIUS_M, Math.min(MAX_RADIUS_M, Math.round(radius)));
}

function parsePath(url: URL): number[] | null {
	const raw = url.searchParams.get('path');
	if (!raw) return null;

	const pairs = raw.split(';', MAX_PATH_POINTS).map((pair) => pair.split(',').map(Number));
	const valid =
		pairs.length >= 2 &&
		pairs.every(
			([lat, lon]) =>
				Number.isFinite(lat) &&
				Number.isFinite(lon) &&
				lat >= -90 &&
				lat <= 90 &&
				lon >= -180 &&
				lon <= 180
		);
	return valid ? pairs.flat() : null;
}

export const GET: RequestHandler = async ({ url }) => {
	const path = parsePath(url);
	if (!path) {
		return new Response(JSON.stringify([]), {
			status: 400,
			headers: { 'Content-Type': 'application/json' }
		});
	}

	const tolls = url.searchParams.get('kind') === 'tolls';
	const around = tolls
		? fuelPathBounds(toPairs(path), TOLL_BOUNDS_PADDING_M)
		: `around:${parseRadius(url)},${path.join(',')}`;
	const cacheKey = `${tolls ? 'tolls' : 'pois'}:${around}`;
	const cached = cache.get(cacheKey);
	if (cached) return new Response(cached, { headers: { 'Content-Type': 'application/json' } });

	const data = await queryOverpass(tolls ? tollBoothQuery(around) : roadPoiQuery(around));
	if (!data) {
		return new Response(JSON.stringify([]), {
			status: tolls ? 502 : 200,
			headers: { 'Content-Type': 'application/json', 'X-TrackRide-Degraded': 'overpass' }
		});
	}

	const body = JSON.stringify(
		tolls ? shapeTollBooths(data.elements) : shapeRoadPois(data.elements)
	);
	cache.set(cacheKey, body);
	return new Response(body, { headers: { 'Content-Type': 'application/json' } });
};
