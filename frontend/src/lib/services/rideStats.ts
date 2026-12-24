import type { LatLng } from './routing';
import { haversineM } from '../utils/mapHelpers';

const MOVING_MIN_MS = 0.7;
const TRUST_REPORTED_SPEED_MS = 10_000;
const MIN_STOP_MS = 2 * 60_000;
const MAX_ACCOUNTED_GAP_MS = 90_000;
const MAX_PLAUSIBLE_SPEED_MS = 70;

export interface RideStop {
	coords: LatLng;
	startedAt: number;
	durationMinutes: number;
	distanceKm: number;
}

export interface RideStats {
	startedAt: number;
	endedAt: number;
	movingMinutes: number;
	stoppedMinutes: number;
	averageMovingKmh: number;
	maxSpeedKmh: number;
	stops: RideStop[];
}

export interface RideCheckpoint {
	startedAt: number;
	lastAt: number;
	lastCoords: LatLng | null;
	movingMs: number;
	stoppedMs: number;
	maxSpeedMs: number;
	stops: RideStop[];
	openStop: OpenStop | null;
}

interface OpenStop {
	coords: LatLng;
	startedAt: number;
	distanceM: number;
}

export class RideStatsRecorder {
	private movingMs = 0;
	private stoppedMs = 0;
	private maxSpeedMs = 0;
	private stops: RideStop[] = [];
	private openStop: OpenStop | null = null;
	private lastAt: number;
	private lastCoords: LatLng | null = null;

	constructor(
		private startedAt: number,
		checkpoint?: RideCheckpoint
	) {
		this.lastAt = startedAt;
		if (checkpoint) Object.assign(this, checkpoint);
	}

	checkpoint(): RideCheckpoint {
		const { startedAt, lastAt, lastCoords, movingMs, stoppedMs, maxSpeedMs, stops, openStop } =
			this;
		return {
			startedAt,
			lastAt,
			lastCoords,
			movingMs,
			stoppedMs,
			maxSpeedMs,
			stops: [...stops],
			openStop
		};
	}

	get stationarySince() {
		return this.openStop?.startedAt ?? null;
	}

	get stationaryPosition() {
		return this.openStop?.coords;
	}

	breakSignal() {
		this.closeStop(this.lastAt);
		this.lastCoords = null;
	}

	idleAction(now: number) {
		if (!this.openStop || now - this.lastAt > MAX_ACCOUNTED_GAP_MS) return null;
		const idle = now - this.openStop.startedAt;
		if (idle >= 30 * 60_000) return 'finish';
		if (idle >= 25 * 60_000) return 'warn';
		return null;
	}

	record(now: number, coords: LatLng, reportedSpeedMs: number, distanceM: number): void {
		if (now - this.lastAt > MAX_ACCOUNTED_GAP_MS) {
			this.breakSignal();
			this.lastAt = now;
		}
		const elapsedMs = Math.max(0, now - this.lastAt);
		const displacementSpeedMs =
			this.lastCoords && elapsedMs > 0
				? haversineM(this.lastCoords, coords) / (elapsedMs / 1000)
				: 0;
		const speedMs =
			elapsedMs <= TRUST_REPORTED_SPEED_MS || reportedSpeedMs === 0
				? reportedSpeedMs
				: displacementSpeedMs;
		if (speedMs >= MOVING_MIN_MS) {
			this.movingMs += elapsedMs;
			this.closeStop(this.lastAt);
			if (speedMs <= MAX_PLAUSIBLE_SPEED_MS) this.maxSpeedMs = Math.max(this.maxSpeedMs, speedMs);
		} else {
			this.stoppedMs += elapsedMs;
			this.openStop ??= { coords, startedAt: this.lastAt, distanceM };
		}
		this.lastAt = now;
		this.lastCoords = coords;
	}

	finish(now: number, distanceM: number): RideStats {
		if (this.openStop && now <= this.openStop.startedAt) {
			this.stoppedMs = Math.max(0, this.stoppedMs - (this.lastAt - this.openStop.startedAt));
			this.openStop = null;
		}
		if (this.openStop) this.stoppedMs += Math.max(0, now - this.lastAt);
		this.closeStop(now);
		const movingHours = this.movingMs / 3_600_000;
		return {
			startedAt: this.startedAt,
			endedAt: now,
			movingMinutes: Math.round(this.movingMs / 60_000),
			stoppedMinutes: Math.round(this.stoppedMs / 60_000),
			averageMovingKmh: movingHours > 0 ? Math.round(distanceM / 1000 / movingHours) : 0,
			maxSpeedKmh: Math.round(this.maxSpeedMs * 3.6),
			stops: this.stops
		};
	}

	private closeStop(endedAt: number): void {
		if (!this.openStop) return;
		const durationMs = endedAt - this.openStop.startedAt;
		if (durationMs >= MIN_STOP_MS) {
			this.stops.push({
				coords: this.openStop.coords,
				startedAt: this.openStop.startedAt,
				durationMinutes: Math.round(durationMs / 60_000),
				distanceKm: Math.round(this.openStop.distanceM / 100) / 10
			});
		}
		this.openStop = null;
	}
}
