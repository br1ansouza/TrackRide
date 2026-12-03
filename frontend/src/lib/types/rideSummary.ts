import type { RideStats } from '#lib/services/rideStats.js';
import type { TollPlaza } from '#lib/services/external/overpass.js';

export interface RideInsights {
	stats: RideStats | null;
	tolls: { status: 'loading' | 'ready' | 'unavailable'; plazas: TollPlaza[] };
	planned: { distanceKm: number; minutes: number } | null;
	weather: { minTemp: number; maxTemp: number; rainyStretches: number } | null;
}
