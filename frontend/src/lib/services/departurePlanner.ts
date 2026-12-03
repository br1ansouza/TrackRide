import { classifyRain, type AlertSeverity } from './alerts';
import { calculateRouteScore, type RidingPreference, type RouteScore } from './routeScore';
import { weatherForDeparture, type RouteForecast, type WeatherPoint } from './weather';

const PLANNING_HOURS = 24;
const HOUR_MS = 3_600_000;
const MIN_SCORE_GAIN = 8;
const NEAR_BEST_MARGIN = 2;
const WAIT_STEP_MINUTES = 30;
const WAIT_MAX_MINUTES = 180;

export interface DepartureOption {
	departAt: number;
	immediate: boolean;
	score: RouteScore;
}

export interface RainWindow {
	severity: AlertSeverity;
	fromPlace: string;
	toPlace: string;
	fromKm: number;
	toKm: number;
	fromAt: number;
	toAt: number;
	waitMinutes: number | null;
	waitPlace: string;
}

export function planDepartures(
	forecasts: RouteForecast[],
	preference: RidingPreference,
	now: number
): DepartureOption[] {
	if (forecasts.length === 0) return [];
	const firstFullHour = Math.ceil((now + 1) / HOUR_MS) * HOUR_MS;
	const departures = [
		now,
		...Array.from({ length: PLANNING_HOURS }, (_, hour) => firstFullHour + hour * HOUR_MS)
	];
	return departures.map((departAt, index) => ({
		departAt,
		immediate: index === 0,
		score: calculateRouteScore(weatherForDeparture(forecasts, departAt), preference)
	}));
}

export function bestDeparture(
	options: DepartureOption[],
	currentScore: number
): DepartureOption | null {
	if (options.length === 0) return null;
	const best = Math.max(...options.map((option) => option.score.value));
	if (best - currentScore < MIN_SCORE_GAIN) return null;
	return options.find((option) => option.score.value >= best - NEAR_BEST_MARGIN) ?? null;
}

function rainSeverity(points: WeatherPoint[], from: number, to: number): AlertSeverity | null {
	const severities = points.slice(from, to + 1).map((point) => classifyRain(point.rain));
	if (severities.includes('danger')) return 'danger';
	return severities.includes('warning') ? 'warning' : null;
}

function waitToAvoidRain(
	forecasts: RouteForecast[],
	departAt: number,
	firstWetIndex: number
): number | null {
	for (let wait = WAIT_STEP_MINUTES; wait <= WAIT_MAX_MINUTES; wait += WAIT_STEP_MINUTES) {
		const delayed = weatherForDeparture(forecasts, departAt, (index) =>
			index >= firstWetIndex ? wait : 0
		);
		if (rainSeverity(delayed, firstWetIndex, delayed.length - 1) === null) return wait;
	}
	return null;
}

export function findRainWindows(forecasts: RouteForecast[], departAt: number): RainWindow[] {
	const points = weatherForDeparture(forecasts, departAt);
	const windows: RainWindow[] = [];
	let start = -1;
	for (let index = 0; index <= points.length; index++) {
		const wet = index < points.length && classifyRain(points[index].rain) !== null;
		if (wet && start < 0) start = index;
		if (!wet && start >= 0) {
			const end = index - 1;
			const waitIndex = Math.max(start - 1, 0);
			windows.push({
				severity: rainSeverity(points, start, end) ?? 'warning',
				fromPlace: points[start].locationName,
				toPlace: points[end].locationName,
				fromKm: points[start].distanceKm,
				toKm: points[end].distanceKm,
				fromAt: points[start].arrivalAt ?? departAt,
				toAt: points[end].arrivalAt ?? departAt,
				waitMinutes: waitToAvoidRain(forecasts, departAt, start),
				waitPlace: points[waitIndex].locationName
			});
			start = -1;
		}
	}
	return windows;
}
