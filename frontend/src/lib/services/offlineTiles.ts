import * as maplibregl from 'maplibre-gl';
import type { StyleSpecification, VectorSourceSpecification } from 'maplibre-gl';
import type { LatLng } from './routing';
import { idbGet, idbPut } from '#lib/utils/idb.js';
import { corridorTiles } from '#lib/utils/tileMath.js';
import { haversineM } from '#lib/utils/mapHelpers.js';
import type { ThemeMode } from '#lib/stores/theme.svelte.js';

const STYLE_URLS: Record<ThemeMode, string> = {
	dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
	light: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json'
};
const STYLE_CACHE_KEYS: Record<ThemeMode, string> = {
	dark: 'map-style',
	light: 'map-style-light'
};
const SPRITE_FILES = ['.json', '.png', '@2x.json', '@2x.png'];
const PROTOCOL = 'offline';
const PREFETCH_ZOOMS = [7, 8, 9, 10, 11, 12, 13, 14, 15];
const DECIMATE_STEP_M = 1000;
const CONCURRENCY = 6;
// Keep the exact source in use by MapLibre, even during a background style refresh.
let activeSource: VectorSourceSpecification | undefined;
function activateStyle(style: StyleSpecification) {
	activeSource = Object.values(style.sources).find(
		(s): s is VectorSourceSpecification => s.type === 'vector' && !!s.tiles?.length
	);
	if (activeSource?.tiles) {
		const url = activeSource.tiles[0];
		activeSource.tiles = [url.startsWith('offline://') ? url : toProtocolUrl(url)];
	}
	return style;
}

let protocolRegistered = false;

function decodeJson(buffer: ArrayBuffer): object {
	return JSON.parse(new TextDecoder().decode(buffer));
}

function toProtocolUrl(url: string): string {
	return `${PROTOCOL}://${url.replace(/^https?:\/\//, '')}`;
}

function toFetchUrl(protocolUrl: string): string {
	const stripped = protocolUrl.replace(`${PROTOCOL}://`, '');
	return `https://${stripped.replace(/^https?:?(\/\/|\/)/, '')}`;
}

export function registerOfflineProtocol(): void {
	if (protocolRegistered) return;
	protocolRegistered = true;
	maplibregl.addProtocol(PROTOCOL, async (params, abortController) => {
		const url = toFetchUrl(params.url);
		const cached = await idbGet<ArrayBuffer>('tiles', url).catch(() => undefined);
		if (cached !== undefined) {
			return { data: params.type === 'json' ? decodeJson(cached) : cached };
		}
		const response = await fetch(url, { signal: abortController.signal });
		if (response.status === 204) return { data: new ArrayBuffer(0) };
		if (!response.ok) throw new Error(`Tile ${response.status}: ${url}`);
		const buffer = await response.arrayBuffer();
		idbPut('tiles', url, buffer).catch((error) => console.error('Falha ao cachear tile:', error));
		return { data: params.type === 'json' ? decodeJson(buffer) : buffer };
	});
}

function otherMode(mode: ThemeMode): ThemeMode {
	return mode === 'dark' ? 'light' : 'dark';
}

function cachedStyle(mode: ThemeMode): Promise<StyleSpecification | undefined> {
	return idbGet<StyleSpecification>('cache', STYLE_CACHE_KEYS[mode]).catch(() => undefined);
}

export async function prepareMapStyle(
	mode: ThemeMode
): Promise<{ style: StyleSpecification; mode: ThemeMode; missingBase?: boolean }> {
	const cached = await cachedStyle(mode);
	if (cached) {
		if (navigator.onLine) {
			void refreshMapStyle(mode);
			void warmMapStyle(otherMode(mode));
		}
		return { style: activateStyle(cached), mode };
	}
	const fresh = navigator.onLine ? await refreshMapStyle(mode) : null;
	if (fresh) {
		void warmMapStyle(otherMode(mode));
		return { style: activateStyle(fresh), mode };
	}
	const fallback = await cachedStyle(otherMode(mode));
	if (fallback) return { style: activateStyle(fallback), mode: otherMode(mode) };
	activeSource = undefined;
	// A saved route and live GPS must work even if the base style was evicted.
	return {
		mode,
		missingBase: true,
		style: {
			version: 8,
			sources: {},
			layers: [
				{
					id: 'offline-background',
					type: 'background',
					paint: { 'background-color': mode === 'dark' ? '#20252a' : '#eef1f4' }
				}
			]
		}
	};
}

async function warmMapStyle(mode: ThemeMode): Promise<void> {
	const style = await refreshMapStyle(mode);
	if (!style || typeof style.sprite !== 'string') return;
	const spriteUrl = toFetchUrl(style.sprite);
	await Promise.all(
		SPRITE_FILES.map(async (suffix) => {
			const url = `${spriteUrl}${suffix}`;
			try {
				const existing = await idbGet<ArrayBuffer>('tiles', url);
				if (existing !== undefined) return;
				const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
				if (response.ok) await idbPut('tiles', url, await response.arrayBuffer());
			} catch {}
		})
	);
}

async function refreshMapStyle(mode: ThemeMode): Promise<StyleSpecification | null> {
	try {
		const styleResponse = await fetch(STYLE_URLS[mode], { signal: AbortSignal.timeout(8000) });
		if (!styleResponse.ok) throw new Error(`Style ${styleResponse.status}`);
		const style: StyleSpecification = await styleResponse.json();

		for (const source of Object.values(style.sources)) {
			if (source.type !== 'vector' || !source.url) continue;
			const tileJsonResponse = await fetch(source.url, { signal: AbortSignal.timeout(8000) });
			if (!tileJsonResponse.ok) throw new Error(`TileJSON ${tileJsonResponse.status}`);
			const tileJson: { tiles: string[]; minzoom?: number; maxzoom?: number } =
				await tileJsonResponse.json();
			const template = tileJson.tiles[0];
			const vectorSource = source as VectorSourceSpecification;
			delete vectorSource.url;
			vectorSource.tiles = [toProtocolUrl(template)];
			vectorSource.minzoom = tileJson.minzoom ?? 0;
			vectorSource.maxzoom = tileJson.maxzoom ?? 14;
		}
		if (style.glyphs) style.glyphs = toProtocolUrl(style.glyphs);
		if (style.sprite && typeof style.sprite === 'string')
			style.sprite = toProtocolUrl(style.sprite);

		idbPut('cache', STYLE_CACHE_KEYS[mode], style).catch((error) =>
			console.error('Falha ao cachear style:', error)
		);
		return style;
	} catch {
		return null;
	}
}

function decimate(coords: LatLng[], stepM: number): LatLng[] {
	if (coords.length === 0) return [];
	const result: LatLng[] = [coords[0]];
	let last = coords[0];
	for (const point of coords) {
		if (haversineM(last, point) >= stepM) {
			result.push(point);
			last = point;
		}
	}
	return result;
}

export interface PrefetchResult {
	downloaded: number;
	failed: number;
	total: number;
}

export async function prefetchRouteTiles(
	coords: LatLng[],
	onProgress: (done: number, total: number) => void,
	signal: AbortSignal
): Promise<PrefetchResult> {
	const source = activeSource;
	if (!source?.tiles?.[0]) throw new Error('Mapa indisponível');
	const template = toFetchUrl(source.tiles[0]);
	const zooms = PREFETCH_ZOOMS.filter(
		(z) => z >= (source.minzoom ?? 0) && z <= (source.maxzoom ?? 14)
	);
	if (!zooms.length) throw new Error('Escala de mapa indisponível');
	const tiles = corridorTiles(decimate(coords, DECIMATE_STEP_M), zooms);
	let next = 0;
	let done = 0;
	let downloaded = 0;
	let failed = 0;

	async function worker(): Promise<void> {
		while (next < tiles.length && !signal.aborted && navigator.onLine) {
			const tile = tiles[next++];
			const url = template
				.replace('{z}', String(tile.z))
				.replace('{x}', String(tile.x))
				.replace('{y}', String(tile.y));
			const existing = await idbGet<ArrayBuffer>('tiles', url).catch(() => undefined);
			if (existing === undefined) {
				try {
					const response = await fetch(url, {
						signal: AbortSignal.any([signal, AbortSignal.timeout(12000)])
					});
					if (response.ok) {
						await idbPut('tiles', url, await response.arrayBuffer());
						downloaded++;
					} else {
						failed++;
					}
				} catch {
					failed++;
				}
			}
			done++;
			onProgress(done, tiles.length);
		}
	}

	await Promise.all(Array.from({ length: CONCURRENCY }, worker));
	return { downloaded, failed: failed + tiles.length - done, total: tiles.length };
}
