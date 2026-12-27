import { distancesToEnd, type LaneGuide } from '../utils/guidance';
import { rideStatus } from './rideStatus.svelte';
import type { LatLng } from '#lib/services/routing.js';
import { RideStatsRecorder, type RideCheckpoint } from '#lib/services/rideStats.js';
import type { NavigationFix } from '#lib/utils/navigationMotion.js';
import { bearingAlongPath, calculateBearing, haversineM } from '#lib/utils/mapHelpers.js';
import type { RoadPosition } from '#lib/utils/roadAhead.js';
import { snapToPath } from '#lib/utils/geoMath.js';
import {
	getLastPosition,
	startBackgroundWatch,
	stopBackgroundWatch,
	type GeoFix
} from '#lib/services/geolocation.js';

const OFF_ROUTE_BASE_M = 40;
const OFF_ROUTE_MAX_M = 90;
const OFF_ROUTE_IMMEDIATE_RATIO = 3;
const OFF_ROUTE_CONFIRM_TRAVEL_M = 25;
const OFF_ROUTE_CONFIRM_MS = 5000;
const OFF_ROUTE_RETURNING_M = 3;
const REROUTE_COOLDOWN_MS = 10000;

const ACCURACY_REJECT_M = 50;
const ACCURACY_DISTANCE_M = 25;
const MIN_STEP_M = 3;
const STOPPED_MS = 0.7;
const SPEED_ALPHA = 0.5;
const SPEED_STALE_MS = 1500;
const SPEED_TICK_MS = 100;

export interface FreeRideDraft {
	id: string;
	path: LatLng[];
	distanceM: number;
	stats: RideCheckpoint;
	extendedAt: number | null;
}

export interface FreeRideOptions {
	id: string;
	draft?: FreeRideDraft;
	persist: (draft: FreeRideDraft) => void;
	warn: (arrival: number | null) => void;
	finish: () => void;
}

export interface TrackingOptions {
	lanes?: LaneGuide[];
	plannedRoute: LatLng[];
	approachRoute?: LatLng[];
	routeOrigin?: LatLng;
	onReroute: (position: LatLng, bearingDeg: number | null) => void;
	onApproachComplete?: () => void;
}

const APPROACH_ARRIVAL_M = 50;

export function useTracking() {
	let offRoute = $state(false);
	let gpsLost = $state(false);
	let trackedPath: LatLng[] = [];
	let currentPosition = $state<LatLng | null>(null);
	let startTime = $state<number>(0);
	let elapsed = $state(0);
	let speedMs = $state(0);
	let distanceM = $state(0);
	let timerInterval = $state<ReturnType<typeof setInterval>>();
	let speedInterval = $state<ReturnType<typeof setInterval>>();
	let lastFix: GeoFix | null = null;
	let statsRecorder: RideStatsRecorder | null = null;
	let lastFixAt = 0;
	let free: FreeRideOptions | null = null;
	let warning = $state<number | null>(null);
	let extendedAt: number | null = null;
	let lastSaved = 0;

	function checkpoint(force = false) {
		if (!free || !statsRecorder || trackedPath.length < 2 || distanceM < 50) return;
		const now = Date.now();
		if (!force && now - lastSaved < 10_000) return;
		lastSaved = now;
		free.persist({
			id: free.id,
			path: [...trackedPath],
			distanceM,
			stats: statsRecorder.checkpoint(),
			extendedAt
		});
	}

	function updateIdle() {
		if (!free || !statsRecorder) return;
		const arrival = statsRecorder.stationarySince;
		const action = arrival === extendedAt ? null : statsRecorder.idleAction(Date.now());
		if (action === 'finish') {
			free.finish();
			return;
		}
		const next = action === 'warn' ? arrival : null;
		if (next !== warning) {
			warning = next;
			checkpoint(true);
			free.warn(next);
		}
	}

	function continueRide() {
		if (warning === null) return;
		extendedAt = warning;
		updateIdle();
	}
	let targetSpeedMs = 0;
	let plannedRoute = $state.raw<LatLng[]>([]);
	let lanes = $state.raw<LaneGuide[]>([]);
	const meters = $derived(distancesToEnd(plannedRoute));
	const remaining = $derived.by(() => {
		if (!plannedRoute.length || offRoute || gpsLost) return null;
		if (inApproach && currentPosition && approachRoute.length > 1) {
			const snap = snapToPath(approachRoute, currentPosition);
			return (
				meters[0] +
				approachMeters[snap.index + 1] +
				haversineM(snap.point, approachRoute[snap.index + 1])
			);
		}
		if (!roadPosition) return navigation?.timestamp ? null : meters[0];
		const next = roadPosition.index + 1;
		return meters[next] + haversineM(roadPosition.point, plannedRoute[next]);
	});
	const guide = $derived.by(() => {
		if (!roadPosition || remaining === null || inApproach) return null;
		const lane = lanes.find(
			(l) => l.index > roadPosition!.index && remaining! - meters[l.index] > 2
		);
		if (!lane) return null;
		const distance = remaining - meters[lane.index];
		return distance <= 1000 ? { lanes: lane.lanes, exit: lane.exit, distance } : null;
	});
	let onReroute: ((pos: LatLng, bearingDeg: number | null) => void) | null = null;
	let snapIndex = 0;
	let roadPosition = $state.raw<RoadPosition | null>(null);
	let snappedPosition = $state.raw<LatLng | null>(null);
	let displayPath: LatLng[] = [];
	let displayIndex: number | null = null;
	let navigation = $state.raw<NavigationFix | null>(null);
	let approachRoute = $state.raw<LatLng[]>([]);
	const approachMeters = $derived(distancesToEnd(approachRoute));
	let offRouteSince = 0;
	let offRouteFixes = 0;
	let offRouteAnchor: LatLng | null = null;
	let offRouteLastDistance = 0;
	let lastRerouteAt = 0;
	let inApproach = $state(false);
	let routeOrigin: LatLng | null = null;
	let onApproachComplete: (() => void) | null = null;

	function offRouteThreshold(fix: GeoFix): number {
		const accuracy = fix.accuracyM ?? 15;
		return Math.min(OFF_ROUTE_MAX_M, Math.max(OFF_ROUTE_BASE_M, accuracy * 2));
	}

	function headingOf(fix: GeoFix): number | null {
		if (fix.bearingDeg !== null) return fix.bearingDeg;
		if (trackedPath.length < 2) return null;
		return calculateBearing(trackedPath[trackedPath.length - 2], fix.coords);
	}

	function checkOffRoute(fix: GeoFix) {
		if (inApproach && routeOrigin) {
			if (haversineM(fix.coords, routeOrigin) <= APPROACH_ARRIVAL_M) {
				inApproach = false;
				routeOrigin = null;
				onApproachComplete?.();
			}
			return;
		}
		if (plannedRoute.length < 2 || !onReroute) return;

		const snap = snapToPath(plannedRoute, fix.coords, snapIndex);
		snapIndex = snap.index;
		if (snap.distanceM <= ACCURACY_DISTANCE_M && (fix.accuracyM ?? 0) <= ACCURACY_DISTANCE_M) {
			roadPosition = { index: snap.index, point: snap.point, speedMs: targetSpeedMs };
		}

		const now = Date.now();
		const threshold = offRouteThreshold(fix);
		snappedPosition = snap.distanceM <= threshold ? snap.point : null;

		if (snap.distanceM <= threshold) {
			offRoute = false;
			resetOffRoute();
			return;
		}

		if (snap.distanceM >= threshold * OFF_ROUTE_IMMEDIATE_RATIO) {
			fireReroute(fix, now);
			return;
		}

		if (!offRouteAnchor) {
			offRouteAnchor = fix.coords;
			offRouteSince = now;
			offRouteLastDistance = snap.distanceM;
			offRouteFixes = 1;
			return;
		}

		const returning = snap.distanceM < offRouteLastDistance - OFF_ROUTE_RETURNING_M;
		offRouteLastDistance = snap.distanceM;
		if (returning) {
			resetOffRoute();
			return;
		}

		offRouteFixes++;
		const traveledM = haversineM(offRouteAnchor, fix.coords);
		const confirmed =
			offRouteFixes >= 2 &&
			(traveledM >= OFF_ROUTE_CONFIRM_TRAVEL_M || now - offRouteSince >= OFF_ROUTE_CONFIRM_MS);
		if (confirmed) fireReroute(fix, now);
	}

	function resetOffRoute() {
		offRouteAnchor = null;
		offRouteSince = 0;
		offRouteFixes = 0;
		offRouteLastDistance = 0;
	}

	function fireReroute(fix: GeoFix, now: number) {
		if (now - lastRerouteAt < REROUTE_COOLDOWN_MS) return;
		lastRerouteAt = now;
		offRoute = true;
		resetOffRoute();
		onReroute?.(fix.coords, headingOf(fix));
	}

	function instantSpeedMs(fix: GeoFix): number {
		if (fix.speedMs !== null && fix.speedMs >= 0) return fix.speedMs;
		if (!lastFix) return 0;
		const dt = (fix.timestamp - lastFix.timestamp) / 1000;
		if (dt <= 0.2) return targetSpeedMs;
		return haversineM(lastFix.coords, fix.coords) / dt;
	}

	function snapForDisplay(fix: GeoFix): LatLng {
		if (inApproach || plannedRoute.length < 2) return fix.coords;
		const snap = snapToPath(plannedRoute, fix.coords, snapIndex);
		return snap.distanceM <= offRouteThreshold(fix) ? snap.point : fix.coords;
	}

	function updateNavigation(fix: GeoFix, moved: boolean) {
		let position = snappedPosition ?? fix.coords;
		if (
			navigation &&
			!moved &&
			targetSpeedMs === 0 &&
			haversineM(navigation.position, position) < MIN_STEP_M
		) {
			position = navigation.position;
		}
		const previous = displayPath.at(-1);
		const index = snappedPosition ? snapIndex : null;
		let bearing = navigation?.bearing;
		if (targetSpeedMs > 0) {
			// Slow riding may cover less than five metres per fix.
			for (let i = displayPath.length - 1; i >= Math.max(0, displayPath.length - 8); i--) {
				if (haversineM(displayPath[i], position) < 5) continue;
				bearing = calculateBearing(displayPath[i], position);
				break;
			}
		}
		if (bearing === undefined || !displayPath.length) {
			bearing =
				bearingAlongPath(inApproach ? approachRoute : plannedRoute, position) ??
				fix.bearingDeg ??
				0;
		}

		if (moved) {
			// Follow the road between successive projections without joining distant
			// branches of a loop, or stitching an old route onto a reroute.
			if (
				previous &&
				index !== null &&
				displayIndex !== null &&
				index > displayIndex &&
				index - displayIndex <= 80
			) {
				const bends = plannedRoute.slice(displayIndex + 1, index + 1);
				let length = haversineM(bends.at(-1)!, position);
				for (let i = 0; i < bends.length; i++)
					length += haversineM(bends[i - 1] ?? previous, bends[i]);
				if (length <= 2 * haversineM(previous, position) + 5) displayPath.push(...bends);
			}
			displayIndex = index;
			displayPath.push(position);
		}
		navigation = {
			position,
			bearing,
			speedKmh: targetSpeedMs * 3.6,
			timestamp: fix.timestamp,
			path: displayPath
		};
	}

	function addPoint(fix: GeoFix) {
		if (!rideStatus.active || (navigation && fix.timestamp < navigation.timestamp)) return;
		roadPosition = null;
		if (
			fix.accuracyM !== null &&
			fix.accuracyM > (startTime ? ACCURACY_REJECT_M : ACCURACY_DISTANCE_M)
		) {
			currentPosition = fix.coords;
			snappedPosition = snapForDisplay(fix);
			updateNavigation(fix, false);
			lastFixAt = Date.now();
			gpsLost = false;
			return;
		}

		if (free && fix.accuracyM !== null && fix.accuracyM > ACCURACY_DISTANCE_M) return;
		targetSpeedMs = instantSpeedMs(fix);
		const anchor = statsRecorder?.stationaryPosition;
		if (
			free &&
			anchor &&
			targetSpeedMs < 2.5 &&
			haversineM(anchor, fix.coords) < Math.max(12, fix.accuracyM ?? 0)
		)
			targetSpeedMs = 0;
		if (targetSpeedMs < STOPPED_MS) {
			targetSpeedMs = 0;
			speedMs = 0;
		}

		if (!startTime) {
			const accuracy = fix.accuracyM ?? 10;
			const displacement = trackedPath.length ? haversineM(trackedPath[0], fix.coords) : 0;
			const moving =
				fix.speedMs !== null && fix.speedMs >= 0
					? fix.speedMs >= 1.5
					: displacement >= Math.max(12, accuracy * 1.5) && targetSpeedMs >= 1;
			if (moving) {
				startTime = Date.now();
				statsRecorder = new RideStatsRecorder(startTime);
			} else targetSpeedMs = 0;
		}
		const last = trackedPath[trackedPath.length - 1];
		let moved = !last;
		if (!last) {
			trackedPath = [fix.coords];
		} else {
			const d = haversineM(last, fix.coords);
			const preciseEnough = fix.accuracyM === null || fix.accuracyM <= ACCURACY_DISTANCE_M;
			if (free && !lastFix && d > 200) {
				trackedPath.push(fix.coords);
				moved = true;
			} else if (d >= MIN_STEP_M && preciseEnough && targetSpeedMs >= STOPPED_MS) {
				distanceM += d;
				trackedPath.push(fix.coords);
				moved = true;
			}
		}

		currentPosition = fix.coords;
		lastFix = fix;
		lastFixAt = Date.now();
		statsRecorder?.record(lastFixAt, fix.coords, targetSpeedMs, distanceM);
		gpsLost = false;
		snappedPosition = null;
		checkOffRoute(fix);

		updateNavigation(fix, moved);
		checkpoint(trackedPath.length === 2 && moved);
		updateIdle();
	}

	function tickSpeed() {
		const stale = Date.now() - lastFixAt > SPEED_STALE_MS;
		const goal = stale ? 0 : targetSpeedMs;
		speedMs += (goal - speedMs) * SPEED_ALPHA;
		if (speedMs < STOPPED_MS) speedMs = 0;
	}

	function start(options?: TrackingOptions, session?: FreeRideOptions) {
		free = session ?? null;
		lastSaved = 0;
		extendedAt = session?.draft?.extendedAt ?? null;
		warning = null;
		rideStatus.active = true;
		offRoute = false;
		gpsLost = false;
		trackedPath = [];
		displayPath = [];
		navigation = null;
		displayIndex = null;
		snappedPosition = null;
		distanceM = 0;
		speedMs = 0;
		targetSpeedMs = 0;
		lastFix = null;
		lastFixAt = Date.now();
		const draft = session?.draft;
		startTime = draft?.stats.startedAt ?? 0;
		statsRecorder = draft ? new RideStatsRecorder(startTime, draft.stats) : null;
		lanes = options?.lanes ?? [];
		if (draft) {
			distanceM = draft.distanceM;
			trackedPath = [...draft.path];
			displayPath = [...draft.path];
		}
		elapsed = 0;
		snapIndex = 0;
		lastRerouteAt = 0;
		resetOffRoute();
		plannedRoute = options?.plannedRoute ?? [];
		onReroute = options?.onReroute ?? null;
		approachRoute = options?.approachRoute ?? [];
		inApproach = approachRoute.length > 0;
		routeOrigin = options?.routeOrigin ?? null;
		onApproachComplete = options?.onApproachComplete ?? null;

		const cached = getLastPosition(15000);
		if (cached) {
			currentPosition = cached;
			navigation = {
				position: cached,
				bearing: bearingAlongPath(inApproach ? approachRoute : plannedRoute, cached) ?? 0,
				speedKmh: 0,
				timestamp: 0,
				path: displayPath
			};
		}

		timerInterval = setInterval(() => {
			if (startTime) elapsed = Math.floor((Date.now() - startTime) / 1000);
			gpsLost = Date.now() - lastFixAt > 15000;
			updateIdle();
		}, 1000);
		speedInterval = setInterval(tickSpeed, SPEED_TICK_MS);

		startBackgroundWatch({
			onPosition: addPoint,
			onError() {
				gpsLost = true;
			}
		});
	}

	function updatePlannedRoute(route: LatLng[], guides: LaneGuide[] = []) {
		lanes = guides;
		roadPosition = null;
		plannedRoute = route;
		offRoute = false;
		displayIndex = null;
		snapIndex = 0;
		resetOffRoute();
	}

	function stop(atArrival = false) {
		const endedAt = (atArrival ? statsRecorder?.stationarySince : null) ?? Date.now();
		if (warning !== null) free?.warn(null);
		free = null;
		warning = null;
		clearInterval(timerInterval);
		clearInterval(speedInterval);
		stopBackgroundWatch();
		const result = {
			path: [...trackedPath],
			lastPosition: lastFix?.coords ?? null,
			positionFresh: lastFix !== null && Date.now() - lastFixAt < 15000,
			distanceKm: Math.round(distanceM / 100) / 10,
			durationMinutes: !startTime ? 0 : Math.round((endedAt - startTime) / 60000),
			stats: statsRecorder?.finish(endedAt, distanceM) ?? null
		};
		statsRecorder = null;
		rideStatus.active = false;
		roadPosition = null;
		trackedPath = [];
		displayPath = [];
		navigation = null;
		displayIndex = null;
		snappedPosition = null;
		currentPosition = null;
		distanceM = 0;
		speedMs = 0;
		targetSpeedMs = 0;
		lastFix = null;
		elapsed = 0;
		plannedRoute = [];
		approachRoute = [];
		onReroute = null;
		inApproach = false;
		routeOrigin = null;
		onApproachComplete = null;
		return result;
	}

	let distanceKm = $derived(Math.round(distanceM / 100) / 10);
	let elapsedFormatted = $derived(() => {
		const h = Math.floor(elapsed / 3600);
		const m = Math.floor((elapsed % 3600) / 60);
		const s = elapsed % 60;
		const pad = (n: number) => String(n).padStart(2, '0');
		return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
	});
	let speedKmh = $derived(speedMs * 3.6);

	return {
		get waiting() {
			return !startTime;
		},
		get remaining() {
			return remaining;
		},
		get guide() {
			return guide;
		},
		get active() {
			return rideStatus.active;
		},
		get offRoute() {
			return offRoute;
		},
		get gpsLost() {
			return gpsLost;
		},
		get trackedPath() {
			return trackedPath;
		},
		get navigation() {
			return navigation;
		},
		get roadPosition() {
			return gpsLost || offRoute ? null : roadPosition;
		},
		get snappedPosition() {
			return snappedPosition;
		},
		get currentPosition() {
			return currentPosition;
		},
		get plannedRoute() {
			return plannedRoute;
		},
		get inApproach() {
			return inApproach;
		},
		get distanceKm() {
			return distanceKm;
		},
		get elapsedFormatted() {
			return elapsedFormatted;
		},
		get speedKmh() {
			return speedKmh;
		},
		get warning() {
			return warning;
		},
		checkpoint,
		continueRide,
		start,
		stop,
		updatePlannedRoute
	};
}
