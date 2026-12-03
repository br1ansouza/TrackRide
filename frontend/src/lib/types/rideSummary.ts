import type { RideStats } from '#lib/services/rideStats.js';

export interface RideInsights {
	stats: RideStats | null;
	planned: { distanceKm: number; minutes: number } | null;
	weather: { minTemp: number; maxTemp: number; rainyStretches: number } | null;
}
