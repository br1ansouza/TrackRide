import { laneGuides, type LaneGuide } from '../utils/guidance';
import { fetchOsrmRoute } from './gateway';
import type { OsrmRouteResponse } from './external/osrm';
import { highwayAnchor, highwaySearchPoints, searchLeg } from './alternateHighway';
import { pickRouteOptions, likelyUnpaved } from './routeAlternatives';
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

export interface RoutePlan {
	options: RouteData[];
	additional?: Promise<RouteData[]>;
}

export async function fetchRoutes(
	origin: LatLng,
	destination: LatLng,
	waypoints: LatLng[] = [],
	cancel?: AbortSignal
): Promise<RoutePlan> {
	const data = await fetchOsrmRoute(
		toOsrmCoords([origin, ...waypoints, destination]),
		undefined,
		true
	);
	if (!data || data.code !== 'Ok' || !data.routes.length) return { options: [] };
	const candidates = data.routes.map(routeCandidate);
	const options = pickRouteOptions(candidates);
	const primary = options[0];
	if (
		options.length !== 1 ||
		primary.totalDistance < 30_000 ||
		primary.totalDistance > 1_000_000 ||
		waypoints.length >= 48
	)
		return { options };
	const points = [origin, ...waypoints, destination];
	const fastest = data.routes[candidates.findIndex(({ data }) => data === primary)];
	const leg = searchLeg(fastest);
	if (!leg || fastest.legs.length !== points.length - 1) return { options };
	return { options, additional: discoverAlternatives(points, leg, candidates, primary, cancel) };
}

async function discoverAlternatives(
	points: LatLng[],
	leg: NonNullable<ReturnType<typeof searchLeg>>,
	candidates: ReturnType<typeof routeCandidate>[],
	primary: RouteData,
	cancel?: AbortSignal
): Promise<RouteData[]> {
	const viaIndex = leg.index + 1;
	try {
		const timeout = AbortSignal.timeout(6000);
		const signal = cancel ? AbortSignal.any([timeout, cancel]) : timeout;
		const tried = new Set<string>();
		for (const target of highwaySearchPoints(leg.coords, leg.distance)) {
			const probe = await fetchOsrmRoute(
				toOsrmCoords([target, points[viaIndex]]),
				undefined,
				false,
				signal
			);
			if (!probe) break;
			if (probe.code !== 'Ok') continue;
			const anchor = highwayAnchor(probe, target, leg.distance);
			if (!anchor || tried.has(anchor.join(','))) continue;
			tried.add(anchor.join(','));
			const via = [...points];
			via.splice(viaIndex, 0, anchor);
			const result = await fetchOsrmRoute(toOsrmCoords(via), undefined, false, signal);
			if (!result) break;
			if (result.code !== 'Ok') continue;
			const route = result.routes[0];
			if (
				!route ||
				route.legs.length !== via.length - 1 ||
				route.distance > Math.min(1_000_000, primary.totalDistance * 1.2)
			)
				continue;
			// OSRM splits a via point into arrive/depart steps, which can hide a U-turn.
			const incoming = route.legs[viaIndex - 1].steps?.at(-1)?.maneuver?.bearing_before;
			const outgoing = route.legs[viaIndex].steps?.[0]?.maneuver?.bearing_after;
			if (incoming != null && outgoing != null) {
				const angle = Math.abs(incoming - outgoing);
				if (Math.min(angle, 360 - angle) > 150) continue;
			}
			const candidate = routeCandidate(route);
			if (
				likelyUnpaved(candidate.steps) ||
				candidate.steps.some((step) => step.maneuver?.modifier === 'uturn')
			)
				continue;
			const found = pickRouteOptions([...candidates, candidate]);
			if (found.length > 1) return found;
		}
	} catch {
		// Optional discovery must never prevent planning the original trip.
	}
	return [];
}

function routeCandidate(route: OsrmRouteResponse['routes'][number]) {
	return { data: toRouteData(route), steps: route.legs.flatMap((leg) => leg.steps ?? []) };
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
