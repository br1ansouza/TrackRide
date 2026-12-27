import { laneGuides, type LaneGuide } from '../utils/guidance';
import { fetchOsrmRoute } from './gateway';
import type { OsrmRouteResponse } from './external/osrm';
import { pickRouteOptions } from './routeAlternatives';
import { haversineM } from '#lib/utils/mapHelpers.js';

export type LatLng = [number, number];

export interface RouteData {
	lanes?: LaneGuide[];
	coords: LatLng[];
	totalDuration: number;
	totalDistance: number;
	segmentDurations: number[];
	segmentDistances: number[];
}

export interface RouteOptions {
	bearingDeg?: number | null;
}

const BEARING_TOLERANCE_DEG = 60;

function buildBearings(
	bearingDeg: number | null | undefined,
	pointCount: number
): string | undefined {
	if (bearingDeg === null || bearingDeg === undefined || !Number.isFinite(bearingDeg))
		return undefined;
	const normalized = Math.round(((bearingDeg % 360) + 360) % 360);
	return [`${normalized},${BEARING_TOLERANCE_DEG}`, ...Array(pointCount - 1).fill('')].join(';');
}

function toRouteData(route: OsrmRouteResponse['routes'][number]): RouteData {
	const segmentDurations: number[] = [];
	const segmentDistances: number[] = [];
	for (const leg of route.legs) {
		segmentDurations.push(...(leg.annotation?.duration ?? []));
		segmentDistances.push(...(leg.annotation?.distance ?? []));
	}
	return {
		lanes: laneGuides(route),
		coords: route.geometry.coordinates.map((c) => [c[1], c[0]]),
		totalDuration: route.duration,
		totalDistance: route.distance,
		segmentDurations,
		segmentDistances
	};
}

function toOsrmCoords(points: LatLng[]): string {
	return points.map((p) => `${p[1]},${p[0]}`).join(';');
}

export async function fetchRoute(
	origin: LatLng,
	destination: LatLng,
	waypoints: LatLng[] = [],
	options: RouteOptions = {}
): Promise<RouteData | null> {
	const points = [origin, ...waypoints, destination];
	const data = await fetchOsrmRoute(
		toOsrmCoords(points),
		buildBearings(options.bearingDeg, points.length)
	);
	if (!data || data.code !== 'Ok' || !data.routes.length) return null;
	return toRouteData(data.routes[0]);
}

export async function fetchRoutes(
	origin: LatLng,
	destination: LatLng,
	waypoints: LatLng[] = []
): Promise<RouteData[]> {
	const data = await fetchOsrmRoute(
		toOsrmCoords([origin, ...waypoints, destination]),
		undefined,
		true
	);
	if (!data || data.code !== 'Ok' || !data.routes.length) return [];
	return pickRouteOptions(
		data.routes.map((route) => ({
			data: toRouteData(route),
			steps: route.legs.flatMap((leg) => leg.steps ?? [])
		}))
	);
}

export function routeDataFromPath(coords: LatLng[], totalDurationS: number): RouteData {
	const segmentDistances: number[] = [];
	for (let i = 1; i < coords.length; i++) {
		segmentDistances.push(haversineM(coords[i - 1], coords[i]));
	}
	const totalDistance = segmentDistances.reduce((sum, distance) => sum + distance, 0);
	const secondsPerMeter = totalDistance > 0 ? totalDurationS / totalDistance : 0;
	return {
		coords,
		totalDuration: totalDurationS,
		totalDistance,
		segmentDurations: segmentDistances.map((distance) => distance * secondsPerMeter),
		segmentDistances
	};
}
