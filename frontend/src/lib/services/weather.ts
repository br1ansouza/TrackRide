import type { LatLng, RouteData } from './routing';
import { fetchForecast } from './gateway';

export interface WeatherPoint {
	coords: LatLng;
	temp: number;
	feelsLike: number;
	humidity: number;
	windSpeed: number;
	description: string;
	icon: string;
	locationName: string;
	distanceKm: number;
	estimatedMinutes: number;
	arrivalAt?: number;
	visibility: number;
	rain: number;
	stopType?: string;
}

const MIN_SPACING_KM = 90;

export interface SamplePoint {
	coords: LatLng;
	distanceKm: number;
	estimatedMinutes: number;
	stopType?: string;
	stopName?: string;
}

export function sampleRoutePoints(
	routeData: RouteData,
	spacingKm = MIN_SPACING_KM,
	stops: { coords: LatLng; stopType: string; name: string }[] = []
): SamplePoint[] {
	const { coords, segmentDistances, segmentDurations } = routeData;
	if (coords.length === 0) return [];

	const stopAnchors = stops.map((s) => {
		let bestIdx = 0;
		let bestDist = Infinity;
		for (let i = 0; i < coords.length; i++) {
			const dlat = coords[i][0] - s.coords[0];
			const dlon = coords[i][1] - s.coords[1];
			const d = dlat * dlat + dlon * dlon;
			if (d < bestDist) {
				bestDist = d;
				bestIdx = i;
			}
		}
		return { segIdx: bestIdx, stopType: s.stopType, name: s.name };
	});
	const anchorSet = new Map(stopAnchors.map((a) => [a.segIdx, a]));

	const points: SamplePoint[] = [{ coords: coords[0], distanceKm: 0, estimatedMinutes: 0 }];

	let accDistSinceLastPoint = 0;
	let totalDist = 0;
	let totalTime = 0;

	for (let i = 0; i < segmentDistances.length; i++) {
		totalDist += segmentDistances[i];
		totalTime += segmentDurations[i];
		accDistSinceLastPoint += segmentDistances[i];

		const anchor = anchorSet.get(i + 1);
		if (anchor) {
			points.push({
				coords: coords[i + 1],
				distanceKm: totalDist / 1000,
				estimatedMinutes: totalTime / 60,
				stopType: anchor.stopType,
				stopName: anchor.name
			});
			accDistSinceLastPoint = 0;
			continue;
		}

		if (accDistSinceLastPoint >= spacingKm * 1000) {
			points.push({
				coords: coords[i + 1],
				distanceKm: totalDist / 1000,
				estimatedMinutes: totalTime / 60
			});
			accDistSinceLastPoint = 0;
		}
	}

	const last = coords[coords.length - 1];
	const totalDistKm = routeData.totalDistance / 1000;
	const totalTimeMin = routeData.totalDuration / 60;
	const lastPoint = points[points.length - 1];

	if (lastPoint.coords[0] !== last[0] || lastPoint.coords[1] !== last[1]) {
		if (accDistSinceLastPoint < spacingKm * 500 && points.length > 1) {
			points[points.length - 1] = {
				coords: last,
				distanceKm: totalDistKm,
				estimatedMinutes: totalTimeMin
			};
		} else {
			points.push({ coords: last, distanceKm: totalDistKm, estimatedMinutes: totalTimeMin });
		}
	}

	return points;
}

interface OwmForecastEntry {
	dt: number;
	main: { temp: number; feels_like: number; humidity: number };
	wind: { speed: number };
	weather: { description: string; icon: string }[];
	visibility?: number;
	rain?: { '3h'?: number };
	snow?: { '3h'?: number };
}

export interface ForecastSlot {
	at: number;
	temp: number;
	feelsLike: number;
	humidity: number;
	windSpeed: number;
	description: string;
	icon: string;
	visibility: number;
	rain: number;
}

export interface RouteForecast {
	sample: SamplePoint;
	locationName: string;
	slots: ForecastSlot[];
}

function toSlot(entry: OwmForecastEntry): ForecastSlot | null {
	const condition = entry.weather?.[0];
	if (!condition) return null;
	return {
		at: entry.dt * 1000,
		temp: Math.round(entry.main.temp),
		feelsLike: Math.round(entry.main.feels_like),
		humidity: entry.main.humidity,
		windSpeed: entry.wind.speed,
		description: condition.description,
		icon: condition.icon.replace('n', 'd'),
		visibility: entry.visibility ?? 10000,
		rain: (entry.rain?.['3h'] ?? 0) + (entry.snow?.['3h'] ?? 0)
	};
}

export async function fetchForecastAt(sample: SamplePoint): Promise<RouteForecast | null> {
	const data = await fetchForecast(sample.coords[0], sample.coords[1]);
	const entries = (data?.list ?? []) as OwmForecastEntry[];
	const slots = entries.map(toSlot).filter((slot): slot is ForecastSlot => slot !== null);
	if (slots.length === 0) return null;
	return { sample, locationName: sample.stopName ?? data?.city?.name ?? '', slots };
}

export async function fetchRouteForecasts(
	routeData: RouteData,
	labels?: { origin: string; destination: string },
	stops: { coords: LatLng; stopType: string; name: string }[] = []
): Promise<RouteForecast[]> {
	const samples = sampleRoutePoints(routeData, MIN_SPACING_KM, stops);
	const results = await Promise.all(samples.map(fetchForecastAt));
	const forecasts = results.filter((result): result is RouteForecast => result !== null);
	if (labels && forecasts.length > 0) {
		forecasts[0].locationName = labels.origin;
		forecasts[forecasts.length - 1].locationName = labels.destination;
	}
	return forecasts;
}

export function slotAt(forecast: RouteForecast, at: number): ForecastSlot {
	return forecast.slots.reduce((closest, slot) =>
		Math.abs(slot.at - at) < Math.abs(closest.at - at) ? slot : closest
	);
}

export function weatherForDeparture(
	forecasts: RouteForecast[],
	departAt: number,
	delayMinutes: (forecastIndex: number) => number = () => 0
): WeatherPoint[] {
	return forecasts.map((forecast, index) => {
		const arrivalAt = departAt + (forecast.sample.estimatedMinutes + delayMinutes(index)) * 60_000;
		const slot = slotAt(forecast, arrivalAt);
		return {
			coords: forecast.sample.coords,
			temp: slot.temp,
			feelsLike: slot.feelsLike,
			humidity: slot.humidity,
			windSpeed: slot.windSpeed,
			description: slot.description,
			icon: slot.icon,
			locationName: forecast.locationName,
			distanceKm: Math.round(forecast.sample.distanceKm),
			estimatedMinutes: Math.round(forecast.sample.estimatedMinutes),
			arrivalAt,
			visibility: slot.visibility,
			rain: slot.rain,
			stopType: forecast.sample.stopType
		};
	});
}
