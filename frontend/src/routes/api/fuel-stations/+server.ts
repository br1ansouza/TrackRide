import { dev } from '$app/env';
import { parseLatLon, parseLatLonPath } from '#lib/server/coords.js';
import { fuelBounds, fuelPathBounds, stationsInBounds } from '#lib/services/fuelCatalog.js';
import type { RequestHandler } from './$types';

const DEFAULT_RADIUS_M = 10000;
const MIN_RADIUS_M = 100;
const MAX_RADIUS_M = 10000;
const MAX_PATH_POINTS = 80;
const MAX_PATH_SPAN_DEGREES = 15;

function parseRadius(url: URL): number {
	const radius = Number(url.searchParams.get('radius') ?? DEFAULT_RADIUS_M);
	if (!Number.isFinite(radius)) return DEFAULT_RADIUS_M;
	return Math.max(MIN_RADIUS_M, Math.min(MAX_RADIUS_M, Math.round(radius)));
}

function spansTooMuch(path: [number, number][]): boolean {
	const latitudes = path.map(([lat]) => lat);
	const longitudes = path.map(([, lon]) => lon);
	return (
		Math.max(...latitudes) - Math.min(...latitudes) > MAX_PATH_SPAN_DEGREES ||
		Math.max(...longitudes) - Math.min(...longitudes) > MAX_PATH_SPAN_DEGREES
	);
}

async function catalogFetch(url: URL, fetch: typeof globalThis.fetch): Promise<typeof fetch> {
	if (import.meta.env.SSR && import.meta.env.VITE_STANDALONE !== '1' && !dev) {
		const { env } = await import('cloudflare:workers');
		return (input, init) =>
			env.ASSETS.fetch(typeof input === 'string' ? new URL(input, url) : input, init);
	}
	return fetch;
}

export const GET: RequestHandler = async ({ url, fetch }) => {
	const radius = parseRadius(url);
	const path = parseLatLonPath(url.searchParams.get('path'), MAX_PATH_POINTS);
	const point = parseLatLon(url);

	let bounds: string;
	if (path && !spansTooMuch(path)) {
		bounds = fuelPathBounds(path, radius);
	} else if (!path && point) {
		bounds = fuelBounds(point.lat, point.lon, radius);
	} else {
		return new Response(JSON.stringify([]), {
			status: 400,
			headers: { 'Content-Type': 'application/json' }
		});
	}

	try {
		const stations = await stationsInBounds(bounds, await catalogFetch(url, fetch));
		return Response.json(stations, {
			headers: {
				'Cache-Control': 'public, max-age=86400',
				'X-TrackRide-Source': 'trackride-osm'
			}
		});
	} catch {
		return Response.json(
			{ error: 'fuel_search_unavailable' },
			{ status: 503, headers: { 'Cache-Control': 'no-store' } }
		);
	}
};
