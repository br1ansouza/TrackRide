export interface LatLon {
	lat: number;
	lon: number;
}

export function parseCoord(value: string | null): number {
	if (!value?.trim()) return NaN;
	return Number(value);
}

export function parseLatLon(url: URL): LatLon | null {
	const lat = parseCoord(url.searchParams.get('lat'));
	const lon = parseCoord(url.searchParams.get('lon'));
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
	if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
	return { lat, lon };
}

function inRange(lat: number, lon: number): boolean {
	return (
		Number.isFinite(lat) &&
		Number.isFinite(lon) &&
		lat >= -90 &&
		lat <= 90 &&
		lon >= -180 &&
		lon <= 180
	);
}

function parsePairs(raw: string, maxPairs: number): number[][] | null {
	const pairs = raw.split(';');
	if (pairs.length < 2 || pairs.length > maxPairs) return null;
	const parsed = pairs.map((pair) => pair.split(',').map((value) => parseCoord(value)));
	return parsed.every((values) => values.length === 2) ? parsed : null;
}

export function validLonLatList(raw: string | null, maxPairs: number): raw is string {
	if (!raw) return false;
	const pairs = parsePairs(raw, maxPairs);
	return pairs !== null && pairs.every(([lon, lat]) => inRange(lat, lon));
}

export function parseLatLonPath(raw: string | null, maxPairs: number): [number, number][] | null {
	if (!raw) return null;
	const pairs = parsePairs(raw.split(';', maxPairs).join(';'), maxPairs);
	if (!pairs || !pairs.every(([lat, lon]) => inRange(lat, lon))) return null;
	return pairs as [number, number][];
}
