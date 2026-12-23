import { test, expect } from '@playwright/test';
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
