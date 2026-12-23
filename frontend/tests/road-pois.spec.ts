import { test, expect } from '@playwright/test';
import { nextRoadAlert } from '../src/lib/utils/roadAhead';
import { roadPoisOnRoute } from '../src/lib/utils/roadPoiFilter';
import type { LatLng } from '../src/lib/services/routing';
import type { RoadPoi } from '../src/lib/services/external/overpass';

test('signs follow a bend and the last few metres instead of the shortcut between samples', () => {
	const path: LatLng[] = [
		[0, 0],
		[0, 0.002],
		[0.002, 0.002]
	];
	const points: RoadPoi[] = [
		{ kind: 'traffic_signals', lat: 0, lon: 0.002 },
		{ kind: 'traffic_calming', lat: 0.00199, lon: 0.00202 },
		{ kind: 'stop', lat: 0.001, lon: 0.001 }
	];
	expect(roadPoisOnRoute(points, path, '-0.03,-0.03,0.03,0.03')).toEqual(points.slice(0, 2));
});

test('a later road section still gets signs after hundreds of kilometres', () => {
	const path: LatLng[] = Array.from({ length: 5001 }, (_, i) => [i / 1000, 0]);
	const camera: RoadPoi = { kind: 'speed_camera', lat: 4.9995, lon: 0.0001 };
	expect(roadPoisOnRoute([camera], path, '4.97,-0.03,5.03,0.03')).toEqual([camera]);
});

test('alerts measure distance around bends, ignoring passed, parallel and signal points', () => {
	const path: LatLng[] = [
		[0, 0],
		[0, 0.001],
		[0.002, 0.001]
	];
	const rider = { point: [0, 0.0006] as LatLng, index: 0, speedMs: 15 };
	const bump: RoadPoi = { kind: 'traffic_calming', lat: 0.0005, lon: 0.001 };
	const points: RoadPoi[] = [
		{ kind: 'speed_camera', lat: 0, lon: 0.0004 },
		{ kind: 'stop', lat: 0.0002, lon: 0.0007 },
		{ kind: 'traffic_signals', lat: 0, lon: 0.001 },
		{ kind: 'stop', lat: 0.0006, lon: 0.001 },
		bump
	];
	const next = nextRoadAlert(points, path, rider);
	expect(next?.poi).toEqual(bump);
	expect(next?.distanceM).toBeCloseTo(100, 0);
	expect(nextRoadAlert(points, path, { ...rider, speedMs: 4 })).toBeNull();
	expect(nextRoadAlert(points, path, { index: 1, point: [0.0007, 0.001], speedMs: 20 })).toBeNull();
});
