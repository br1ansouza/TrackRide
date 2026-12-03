import type { RideStats } from './rideStats';
import type { RideInsights } from '#lib/types/rideSummary.js';

export interface RideStatsPayload {
	started_at?: number;
	ended_at?: number;
	moving_minutes?: number;
	stopped_minutes?: number;
	average_moving_kmh?: number;
	max_speed_kmh?: number;
	stops?: {
		started_at: number;
		duration_minutes: number;
		distance_km: number;
		lat: number;
		lon: number;
	}[];
	planned?: { distance_km: number; minutes: number };
	weather?: { min_temp: number; max_temp: number; rainy_stretches: number };
}

export function toRideStatsPayload(insights: RideInsights): RideStatsPayload {
	const { stats, planned, weather } = insights;
	return {
		...(stats && {
			started_at: stats.startedAt,
			ended_at: stats.endedAt,
			moving_minutes: stats.movingMinutes,
			stopped_minutes: stats.stoppedMinutes,
			average_moving_kmh: stats.averageMovingKmh,
			max_speed_kmh: stats.maxSpeedKmh,
			stops: stats.stops.map((stop) => ({
				started_at: stop.startedAt,
				duration_minutes: stop.durationMinutes,
				distance_km: stop.distanceKm,
				lat: stop.coords[0],
				lon: stop.coords[1]
			}))
		}),
		...(planned && { planned: { distance_km: planned.distanceKm, minutes: planned.minutes } }),
		...(weather && {
			weather: {
				min_temp: weather.minTemp,
				max_temp: weather.maxTemp,
				rainy_stretches: weather.rainyStretches
			}
		})
	};
}

function toStats(payload: RideStatsPayload): RideStats | null {
	if (payload.started_at === undefined || payload.ended_at === undefined) return null;
	return {
		startedAt: payload.started_at,
		endedAt: payload.ended_at,
		movingMinutes: payload.moving_minutes ?? 0,
		stoppedMinutes: payload.stopped_minutes ?? 0,
		averageMovingKmh: payload.average_moving_kmh ?? 0,
		maxSpeedKmh: payload.max_speed_kmh ?? 0,
		stops: (payload.stops ?? []).map((stop) => ({
			coords: [stop.lat, stop.lon],
			startedAt: stop.started_at,
			durationMinutes: stop.duration_minutes,
			distanceKm: stop.distance_km
		}))
	};
}

export function toRideInsights(payload: RideStatsPayload): RideInsights {
	return {
		stats: toStats(payload),
		planned: payload.planned
			? { distanceKm: payload.planned.distance_km, minutes: payload.planned.minutes }
			: null,
		weather: payload.weather
			? {
					minTemp: payload.weather.min_temp,
					maxTemp: payload.weather.max_temp,
					rainyStretches: payload.weather.rainy_stretches ?? 0
				}
			: null
	};
}
