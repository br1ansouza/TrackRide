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
const PREFETCH_ZOOMS = [7, 8, 9, 10, 11, 12, 13, 14];
const DECIMATE_STEP_M = 1000;
const CONCURRENCY = 6;
const TEMPLATE_CACHE_KEY = 'map-tile-template';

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
		return { style: cached, mode };
	}
	const fresh = navigator.onLine ? await refreshMapStyle(mode) : null;
	if (fresh) {
		void warmMapStyle(otherMode(mode));
		return { style: fresh, mode };
	}
	const fallback = await cachedStyle(otherMode(mode));
	if (fallback) return { style: fallback, mode: otherMode(mode) };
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
			idbPut('cache', TEMPLATE_CACHE_KEY, template).catch((error) =>
				console.error('Falha ao cachear template:', error)
			);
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
	onProgress: (done: number, total: number) => void
): Promise<PrefetchResult> {
	const cachedTemplate = await idbGet<string>('cache', TEMPLATE_CACHE_KEY);
	if (!cachedTemplate) throw new Error('Template de tiles indisponível');
	const template: string = cachedTemplate;

	const tiles = corridorTiles(decimate(coords, DECIMATE_STEP_M), PREFETCH_ZOOMS);
	const queue = [...tiles];
	let done = 0;
	let downloaded = 0;
	let failed = 0;

	async function worker(): Promise<void> {
		let tile = queue.shift();
		while (tile) {
			const url = template
				.replace('{z}', String(tile.z))
				.replace('{x}', String(tile.x))
				.replace('{y}', String(tile.y));
			const existing = await idbGet<ArrayBuffer>('tiles', url).catch(() => undefined);
			if (existing === undefined) {
				try {
					const response = await fetch(url);
					if (response.ok) {
						await idbPut('tiles', url, await response.arrayBuffer());
						downloaded++;
					} else if (response.status !== 204) {
						failed++;
					}
				} catch {
					failed++;
				}
			}
			done++;
			onProgress(done, tiles.length);
			tile = queue.shift();
		}
	}

	await Promise.all(Array.from({ length: CONCURRENCY }, worker));
	return { downloaded, failed, total: tiles.length };
}
