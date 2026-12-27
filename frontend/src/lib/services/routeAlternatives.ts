import type { LatLng, RouteData } from './routing';
import { haversineM } from '#lib/utils/mapHelpers.js';

const MAX_SHARED_FRACTION = 0.85;
const MIN_DIVERGENT_M = 1500;
const MAX_DURATION_RATIO = 1.35;
const OVERLAP_CELL_DEG = 0.002;
const OVERLAP_SAMPLE_STEP_M = 200;
const UNPAVED_STEP_MIN_M = 1500;
const UNPAVED_STEP_MAX_KMH = 35;
const UNPAVED_TOLERANCE_M = 3000;

export interface RouteStep {
	distance: number;
	duration: number;
}

export interface RouteCandidate {
	data: RouteData;
	steps: RouteStep[];
}

function cellKey(lat: number, lon: number): string {
	return `${Math.round(lat / OVERLAP_CELL_DEG)}:${Math.round(lon / OVERLAP_CELL_DEG)}`;
}

function walkPath(coords: LatLng[], visit: (lat: number, lon: number, lengthM: number) => void) {
	for (let i = 1; i < coords.length; i++) {
		const from = coords[i - 1];
		const to = coords[i];
		const lengthM = haversineM(from, to);
		const pieces = Math.max(1, Math.ceil(lengthM / OVERLAP_SAMPLE_STEP_M));
		for (let piece = 0; piece < pieces; piece++) {
			const t = (piece + 0.5) / pieces;
			visit(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, lengthM / pieces);
		}
	}
}

function occupiedCells(coords: LatLng[]): Set<string> {
	const cells = new Set<string>();
	walkPath(coords, (lat, lon) => cells.add(cellKey(lat, lon)));
	return cells;
}

function touchesCells(cells: Set<string>, lat: number, lon: number): boolean {
	for (let dLat = -1; dLat <= 1; dLat++) {
		for (let dLon = -1; dLon <= 1; dLon++) {
			if (cells.has(cellKey(lat + dLat * OVERLAP_CELL_DEG, lon + dLon * OVERLAP_CELL_DEG)))
				return true;
		}
	}
	return false;
}

export function sharedFraction(candidate: LatLng[], reference: LatLng[]): number {
	const cells = occupiedCells(reference);
	let sharedM = 0;
	let totalM = 0;
	walkPath(candidate, (lat, lon, lengthM) => {
		totalM += lengthM;
		if (touchesCells(cells, lat, lon)) sharedM += lengthM;
	});
	return totalM > 0 ? sharedM / totalM : 1;
}

export function likelyUnpavedM(steps: RouteStep[]): number {
	let total = 0;
	for (const step of steps) {
		if (step.distance < UNPAVED_STEP_MIN_M || step.duration <= 0) continue;
		const kmh = (step.distance / step.duration) * 3.6;
		if (kmh < UNPAVED_STEP_MAX_KMH) total += step.distance;
	}
	return total;
}

export function likelyUnpaved(steps: RouteStep[]): boolean {
	return likelyUnpavedM(steps) > UNPAVED_TOLERANCE_M;
}

function isDistinct(candidate: RouteData, option: RouteData): boolean {
	const shared = sharedFraction(candidate.coords, option.coords);
	return shared <= MAX_SHARED_FRACTION && candidate.totalDistance * (1 - shared) >= MIN_DIVERGENT_M;
}

export function pickRouteOptions(candidates: RouteCandidate[]): RouteData[] {
	if (candidates.length === 0) return [];
	const ordered = [...candidates].sort((a, b) => a.data.totalDuration - b.data.totalDuration);
	const fastest = ordered[0];
	const accepted: RouteData[] = [fastest.data];
	for (const candidate of ordered.slice(1)) {
		if (candidate.data.totalDuration > fastest.data.totalDuration * MAX_DURATION_RATIO) continue;
		if (likelyUnpaved(candidate.steps)) continue;
		if (accepted.every((option) => isDistinct(candidate.data, option))) {
			accepted.push(candidate.data);
		}
	}
	return accepted;
}

export function divergencePoint(candidate: LatLng[], reference: LatLng[]): LatLng {
	const cells = occupiedCells(reference);
	let longest = { start: 0, end: candidate.length - 1, lengthM: 0 };
	let runStart = -1;
	let runLengthM = 0;
	for (let i = 0; i < candidate.length; i++) {
		const apart = !touchesCells(cells, candidate[i][0], candidate[i][1]);
		if (apart && runStart >= 0) runLengthM += haversineM(candidate[i - 1], candidate[i]);
		if (apart && runStart < 0) {
			runStart = i;
			runLengthM = 0;
		}
		if (runStart >= 0 && (!apart || i === candidate.length - 1)) {
			if (runLengthM > longest.lengthM) {
				longest = { start: runStart, end: apart ? i : i - 1, lengthM: runLengthM };
			}
			runStart = -1;
		}
	}
	let walkedM = 0;
	for (let i = longest.start + 1; i <= longest.end; i++) {
		walkedM += haversineM(candidate[i - 1], candidate[i]);
		if (walkedM >= longest.lengthM / 2) return candidate[i];
	}
	return candidate[Math.floor((longest.start + longest.end) / 2)];
}
