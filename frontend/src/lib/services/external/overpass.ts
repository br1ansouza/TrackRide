import { EXTERNAL_USER_AGENT } from './userAgent';

export interface OverpassElement {
	lat?: number;
	lon?: number;
	center?: { lat: number; lon: number };
	tags?: Record<string, string>;
}

const OVERPASS_URLS = [
	'https://overpass-api.de/api/interpreter',
	'https://overpass.private.coffee/api/interpreter'
];
const OVERPASS_TIMEOUT_MS = 6500;

export type RoadPoiKind = 'traffic_signals' | 'stop' | 'speed_camera' | 'traffic_calming';

export interface RoadPoi {
	kind: RoadPoiKind;
	isBump?: boolean;
	limitKmh?: number;
	lat: number;
	lon: number;
}

// Share a rounded map area between nearby views. The margin overlaps the next
// area so a rider approaching the boundary can still see the road ahead.
export function roadPoiArea(lat: number, lon: number): string {
	const y = Math.round(lat * 25) / 25;
	const x = Math.round(lon * 25) / 25;
	return [
		Math.max(-90, y - 0.03),
		Math.max(-180, x - 0.03),
		Math.min(90, y + 0.03),
		Math.min(180, x + 0.03)
	]
		.map((v) => v.toFixed(2))
		.join(',');
}

export async function queryRoadArea(area: string): Promise<RoadPoi[] | null> {
	const query =
		`[out:json][timeout:10][bbox:${area}];(` +
		`node["highway"~"^(traffic_signals|stop|speed_camera)$"];` +
		`node["traffic_calming"];);out body 3000;`;
	// Only send the public map cell to these mirrors, never the rider's path.
	for (const url of [
		'https://overpass.private.coffee/api/interpreter',
		'https://maps.vk.com/osm/tools/overpass/api/interpreter'
	]) {
		try {
			const data = await fetchOverpass(url, query, AbortSignal.timeout(12000));
			return shapeRoadPois(data.elements);
		} catch {
			continue;
		}
	}
	return null;
}

const MAX_ROAD_POIS = 400;

export function roadPoiQuery(around: string): string {
	return (
		`[out:json][timeout:25];(` +
		`node["highway"~"^(traffic_signals|stop|speed_camera)$"](${around});` +
		`node["traffic_calming"](${around});` +
		`);out body ${MAX_ROAD_POIS};`
	);
}

function poiKind(tags: Record<string, string> | undefined): RoadPoiKind | null {
	if (!tags) return null;
	if (tags.highway === 'traffic_signals') return 'traffic_signals';
	if (tags.highway === 'stop') return 'stop';
	if (tags.highway === 'speed_camera') return 'speed_camera';
	if (tags.traffic_calming) return 'traffic_calming';
	return null;
}

export function shapeRoadPois(elements: OverpassElement[]): RoadPoi[] {
	return elements
		.map((element) => ({
			kind: poiKind(element.tags),
			...(element.tags?.highway === 'speed_camera' &&
			/^[1-9]\d{0,2}(?:\s*km\/h)?$/i.test(element.tags.maxspeed ?? '')
				? { limitKmh: parseInt(element.tags.maxspeed, 10) }
				: {}),
			...(['bump', 'hump', 'table', 'cushion'].includes(element.tags?.traffic_calming ?? '')
				? { isBump: true }
				: {}),
			lat: element.lat ?? element.center?.lat,
			lon: element.lon ?? element.center?.lon
		}))
		.filter(
			(poi): poi is RoadPoi => poi.kind !== null && poi.lat !== undefined && poi.lon !== undefined
		);
}

async function fetchOverpass(
	url: string,
	query: string,
	signal: AbortSignal
): Promise<{ elements: OverpassElement[] }> {
	const response = await fetch(url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/x-www-form-urlencoded',
			'User-Agent': EXTERNAL_USER_AGENT
		},
		body: `data=${encodeURIComponent(query)}`,
		signal
	});
	if (!response.ok) throw new Error(`Overpass ${response.status}`);
	const payload = (await response.json()) as { elements?: OverpassElement[]; remark?: string };
	if (payload.remark || !Array.isArray(payload.elements))
		throw new Error('Resposta inválida do Overpass');
	return { elements: payload.elements };
}

export async function queryOverpass(
	query: string,
	concurrent = false
): Promise<{ elements: OverpassElement[] } | null> {
	if (!concurrent) {
		for (const url of OVERPASS_URLS) {
			try {
				return await fetchOverpass(url, query, AbortSignal.timeout(OVERPASS_TIMEOUT_MS));
			} catch {
				continue;
			}
		}
		return null;
	}

	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);
	const requests = OVERPASS_URLS.map((url) => fetchOverpass(url, query, controller.signal));

	try {
		const result = await Promise.any(requests);
		controller.abort();
		return result;
	} catch {
		return null;
	} finally {
		clearTimeout(timeout);
	}
}
