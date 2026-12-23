import type { LatLng } from '#lib/services/routing.js';
import { haversineM } from './mapHelpers';

export interface NavigationFix {
	position: LatLng;
	bearing: number;
	speedKmh: number;
	timestamp: number;
	// Append-only for the duration of a trip. Only confirmed movement extends it.
	path: LatLng[];
}

export interface NavigationFrame {
	position: LatLng;
	bearing: number;
	speedKmh: number;
	// Number of confirmed vertices already passed by the animated marker.
	passed: number;
}

export function turnDelta(from: number, to: number) {
	return ((to - from + 540) % 360) - 180;
}

export function interpolatePosition(a: LatLng, b: LatLng, t: number): LatLng {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

// Use one clock for the rider, trail and camera. Retarget from the last painted
// frame, preserving any bends between that frame and the newest observation.
export class NavigationMotion {
	private from: NavigationFrame;
	private target: NavigationFix;
	private startedAt = 0;
	private duration = 0;
	private cadence = 1000;
	private distances: number[] = [];
	private length = 0;
	frame: NavigationFrame;

	constructor(fix: NavigationFix) {
		this.target = fix;
		this.frame = this.from = { ...fix, passed: fix.path.length };
	}

	update(fix: NavigationFix, now: number) {
		const interval = fix.timestamp - this.target.timestamp;
		if (interval >= 300 && interval <= 2500) {
			this.cadence += (interval - this.cadence) * 0.35;
		}
		this.from = this.frame;
		this.target = fix;
		this.startedAt = now;
		// A little overlap absorbs scheduling jitter. Never keep moving beyond
		// the last fix or replay a long backlog after resuming the app.
		this.duration = Math.min(1400, this.cadence * 1.08);
		this.distances = [];
		this.length = 0;
		let previous = this.from.position;
		for (let i = this.from.passed; i < fix.path.length; i++) {
			this.length += haversineM(previous, fix.path[i]);
			this.distances.push(this.length);
			previous = fix.path[i];
		}
		this.length += haversineM(previous, fix.position);
		if (
			this.length === 0 &&
			fix.bearing === this.from.bearing &&
			fix.speedKmh === this.from.speedKmh
		)
			this.duration = 0;
	}

	advance(now: number): boolean {
		const t = this.duration ? Math.max(0, (now - this.startedAt) / this.duration) : 1;
		const { from, target } = this;
		if (t >= 1) {
			this.frame = { ...target, passed: target.path.length };
			return false;
		}
		const distance = t * this.length;
		let i = 0;
		while (i < this.distances.length && this.distances[i] <= distance) i++;
		const passed = from.passed + i;
		const start = i ? target.path[passed - 1] : from.position;
		const end = target.path[passed] ?? target.position;
		const offset = i ? this.distances[i - 1] : 0;
		const span = (this.distances[i] ?? this.length) - offset;
		this.frame = {
			position: interpolatePosition(start, end, span ? (distance - offset) / span : 1),
			bearing: (from.bearing + turnDelta(from.bearing, target.bearing) * t + 360) % 360,
			speedKmh: from.speedKmh + (target.speedKmh - from.speedKmh) * t,
			passed
		};
		return true;
	}
}
