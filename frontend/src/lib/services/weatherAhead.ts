import type { LatLng } from './routing';
import { classifyRain, THRESHOLDS, type AlertSeverity } from './alerts';
import { fetchFuelStations } from './gateway';
import { fetchForecastAt, slotAt } from './weather';
import { closestRouteIndex, haversineM } from '#lib/utils/mapHelpers.js';

const LOOKAHEAD_KM = [10, 20, 30, 45, 60];
const MIN_ETA_SPEED_MS = 16.7;
const SHELTER_LATERAL_M = 400;
const SHELTER_MIN_AHEAD_M = 1500;

export interface WeatherAhead {
	kind: 'rain' | 'wind';
	severity: AlertSeverity;
	distanceKm: number;
	etaMinutes: number;
	place: string;
	shelter: { name: string; distanceKm: number } | null;
}

interface AheadPoint {
	coords: LatLng;
	index: number;
	distanceM: number;
}

function pointsAhead(route: LatLng[], fromIndex: number): AheadPoint[] {
	const points: AheadPoint[] = [];
	let travelled = 0;
	let target = 0;
	for (let i = fromIndex + 1; i < route.length && target < LOOKAHEAD_KM.length; i++) {
		travelled += haversineM(route[i - 1], route[i]);
		if (travelled >= LOOKAHEAD_KM[target] * 1000) {
			points.push({ coords: route[i], index: i, distanceM: travelled });
			target++;
		}
	}
	return points;
}

async function findShelter(
	route: LatLng[],
	fromIndex: number,
	hazardIndex: number
): Promise<WeatherAhead['shelter']> {
	const stretch = route.slice(fromIndex, hazardIndex + 1);
	const { stations } = await fetchFuelStations({
		path: stretch,
		radius: SHELTER_LATERAL_M
	}).catch(() => ({ stations: [] }));
	let best: WeatherAhead['shelter'] = null;
	for (const station of stations) {
		const position: LatLng = [station.lat, station.lon];
		const nearest = closestRouteIndex(stretch, position);
		if (haversineM(stretch[nearest], position) > SHELTER_LATERAL_M) continue;
		let aheadM = 0;
		for (let i = 1; i <= nearest; i++) aheadM += haversineM(stretch[i - 1], stretch[i]);
		if (aheadM < SHELTER_MIN_AHEAD_M) continue;
		if (!best || aheadM / 1000 < best.distanceKm) {
			best = { name: station.name || 'Posto', distanceKm: Math.round(aheadM / 1000) };
		}
	}
	return best;
}

export async function findWeatherAhead(
	route: LatLng[],
	position: LatLng,
	speedMs: number,
	now: number
): Promise<WeatherAhead | null> {
	if (route.length < 2) return null;
	const riderIndex = closestRouteIndex(route, position);
	const etaSpeedMs = Math.max(speedMs, MIN_ETA_SPEED_MS);
	const ahead = pointsAhead(route, riderIndex);
	let unanswered = 0;
	for (const point of ahead) {
		const etaMinutes = point.distanceM / etaSpeedMs / 60;
		const forecast = await fetchForecastAt({
			coords: point.coords,
			distanceKm: point.distanceM / 1000,
			estimatedMinutes: etaMinutes
		});
		if (!forecast) {
			unanswered++;
			continue;
		}
		const slot = slotAt(forecast, now + etaMinutes * 60_000);
		const rain = classifyRain(slot.rain);
		const hazard: Pick<WeatherAhead, 'kind' | 'severity'> | null = rain
			? { kind: 'rain', severity: rain }
			: slot.windSpeed >= THRESHOLDS.wind.danger
				? { kind: 'wind', severity: 'danger' }
				: null;
		if (!hazard) continue;
		return {
			...hazard,
			distanceKm: Math.round(point.distanceM / 1000),
			etaMinutes: Math.round(etaMinutes),
			place: forecast.locationName,
			shelter: await findShelter(route, riderIndex, point.index)
		};
	}
	if (ahead.length > 0 && unanswered === ahead.length) {
		throw new Error('Previsão à frente indisponível');
	}
	return null;
}
