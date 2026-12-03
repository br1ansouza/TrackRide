import type { LatLng, RouteData } from './routing';
import type { RidingPreference } from './routeScore';
import { calculateBearing, haversineM } from '#lib/utils/mapHelpers.js';

export interface RouteCharacter {
	curvyKm: number;
	coastalKm: number;
}

type LonLat = [number, number];

const RESAMPLE_STEP_M = 50;
const CURVE_WINDOW_M = 500;
const CURVY_DEG_PER_KM = 90;
const COAST_SAMPLE_STEP_M = 2000;
const COAST_NEAR_M = 3000;
const COAST_SEARCH_DEG = 0.3;
const METERS_PER_DEGREE = 111_320;
const NOTABLE_MIN_KM = 20;
const NOTABLE_MIN_SHARE = 0.15;
const NOTABLE_MIN_SHARE_KM = 5;
const DISTINCT_TRAIT_KM = 15;
const PREFERRED_MIN_GAIN_KM = 15;

const characterByPath = new WeakMap<LatLng[], RouteCharacter>();
let coastlineSegments: Promise<[LonLat, LonLat][]> | null = null;

function resample(coords: LatLng[], stepM: number): LatLng[] {
	const points: LatLng[] = [coords[0]];
	let sinceLast = 0;
	for (let i = 1; i < coords.length; i++) {
		sinceLast += haversineM(coords[i - 1], coords[i]);
		if (sinceLast >= stepM) {
			points.push(coords[i]);
			sinceLast = 0;
		}
	}
	return points;
}

function headingChange(from: number, to: number): number {
	return Math.abs(((to - from + 540) % 360) - 180);
}

export function curvyMeters(coords: LatLng[]): number {
	if (coords.length < 3) return 0;
	const points = resample(coords, RESAMPLE_STEP_M);
	let curvy = 0;
	let windowTurn = 0;
	let windowLength = 0;
	for (let i = 2; i < points.length; i++) {
		windowLength += haversineM(points[i - 1], points[i]);
		windowTurn += headingChange(
			calculateBearing(points[i - 2], points[i - 1]),
			calculateBearing(points[i - 1], points[i])
		);
		if (windowLength < CURVE_WINDOW_M) continue;
		if (windowTurn / (windowLength / 1000) >= CURVY_DEG_PER_KM) curvy += windowLength;
		windowTurn = 0;
		windowLength = 0;
	}
	return curvy;
}

function loadCoastline(): Promise<[LonLat, LonLat][]> {
	coastlineSegments ??= import('#lib/assets/coastline-south-america.json')
		.then((module) =>
			(module.default as LonLat[][]).flatMap((line) =>
				line.slice(1).map((point, index): [LonLat, LonLat] => [line[index], point])
			)
		)
		.catch((error) => {
			coastlineSegments = null;
			throw error;
		});
	return coastlineSegments;
}

function nearCoast(point: LatLng, segments: [LonLat, LonLat][]): boolean {
	const [lat, lon] = point;
	const lonScale = Math.cos((lat * Math.PI) / 180);
	for (const [start, end] of segments) {
		if (Math.min(start[1], end[1]) - lat > COAST_SEARCH_DEG) continue;
		if (lat - Math.max(start[1], end[1]) > COAST_SEARCH_DEG) continue;
		if (Math.min(start[0], end[0]) - lon > COAST_SEARCH_DEG) continue;
		if (lon - Math.max(start[0], end[0]) > COAST_SEARCH_DEG) continue;
		const startX = (start[0] - lon) * lonScale;
		const startY = start[1] - lat;
		const deltaX = (end[0] - lon) * lonScale - startX;
		const deltaY = end[1] - lat - startY;
		const lengthSquared = deltaX * deltaX + deltaY * deltaY;
		const along =
			lengthSquared === 0
				? 0
				: Math.max(0, Math.min(1, -(startX * deltaX + startY * deltaY) / lengthSquared));
		const distanceM =
			Math.hypot(startX + along * deltaX, startY + along * deltaY) * METERS_PER_DEGREE;
		if (distanceM <= COAST_NEAR_M) return true;
	}
	return false;
}

export async function describeRoute(coords: LatLng[]): Promise<RouteCharacter> {
	const known = characterByPath.get(coords);
	if (known) return known;
	const segments = await loadCoastline();
	const samples = resample(coords, COAST_SAMPLE_STEP_M);
	const coastalSamples = samples.filter((sample) => nearCoast(sample, segments)).length;
	const character = {
		curvyKm: Math.round(curvyMeters(coords) / 1000),
		coastalKm: Math.round((coastalSamples * COAST_SAMPLE_STEP_M) / 1000)
	};
	characterByPath.set(coords, character);
	return character;
}

function isNotable(km: number, totalKm: number): boolean {
	return km >= NOTABLE_MIN_KM || (km >= NOTABLE_MIN_SHARE_KM && km >= totalKm * NOTABLE_MIN_SHARE);
}

export function notableTraits(character: RouteCharacter, totalDistanceM: number) {
	const totalKm = totalDistanceM / 1000;
	return {
		curvyKm: isNotable(character.curvyKm, totalKm) ? character.curvyKm : null,
		coastalKm: isNotable(character.coastalKm, totalKm) ? character.coastalKm : null
	};
}

export function alternativeName(character: RouteCharacter, fastest: RouteCharacter): string | null {
	const extraCurves = character.curvyKm - fastest.curvyKm;
	const extraCoast = character.coastalKm - fastest.coastalKm;
	if (extraCurves >= DISTINCT_TRAIT_KM && extraCurves >= extraCoast) return 'Mais curvas';
	if (extraCoast >= DISTINCT_TRAIT_KM) return 'Pelo litoral';
	return null;
}

function enjoymentKm(character: RouteCharacter): number {
	return character.curvyKm + character.coastalKm;
}

export function preferredRouteIndex(
	characters: RouteCharacter[],
	preference: RidingPreference
): number {
	if (preference !== 'calm' || characters.length < 2) return 0;
	let best = 0;
	for (let index = 1; index < characters.length; index++) {
		if (enjoymentKm(characters[index]) > enjoymentKm(characters[best])) best = index;
	}
	return enjoymentKm(characters[best]) - enjoymentKm(characters[0]) >= PREFERRED_MIN_GAIN_KM
		? best
		: 0;
}

export async function describeRoutes(options: RouteData[]): Promise<RouteCharacter[]> {
	return Promise.all(options.map((option) => describeRoute(option.coords)));
}
