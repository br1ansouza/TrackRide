import * as maplibregl from 'maplibre-gl';
import type { LatLng, RouteData } from '#lib/services/routing.js';
import { divergencePoint } from '#lib/services/routeAlternatives.js';
import type { ThemeMode } from '#lib/stores/theme.svelte.js';
import { lineColor } from '#lib/utils/mapTheme.js';
import { toLineCoords, toLngLat } from '#lib/utils/mapHelpers.js';
import { formatTime } from '#lib/utils/routeFormat.js';

const SOURCE_ID = 'route-alternatives';
const HIT_LAYER_ID = 'route-alternatives-hit';
const SELECTED_ROUTE_LAYER_ID = 'route-line';
const FADE_MS = 450;
const HIT_WIDTH_PX = 32;
const LINE_LAYOUT = { 'line-cap': 'round', 'line-join': 'round' } as const;

function widthByZoom(near: number, mid: number, far: number) {
	return ['interpolate', ['linear'], ['zoom'], 10, near, 15, mid, 18, far] as [
		'interpolate',
		['linear'],
		['zoom'],
		...number[]
	];
}

function durationDifference(option: RouteData, selected: RouteData): string {
	const minutes = Math.round(option.totalDuration / 60) - Math.round(selected.totalDuration / 60);
	if (minutes === 0) return 'Mesmo tempo';
	return `${minutes < 0 ? '−' : '+'}${formatTime(Math.abs(minutes))}`;
}

export class MapRouteAlternatives {
	private labels: maplibregl.Marker[] = [];
	private paths: LatLng[][] = [];
	private enabled = true;

	constructor(
		private map: maplibregl.Map,
		private onSelect: (routeIndex: number) => void
	) {}

	get coords(): LatLng[] {
		return this.paths.flat();
	}

	get visible(): boolean {
		return this.paths.length > 0;
	}

	addLayers(mode: ThemeMode): void {
		const color = (layerId: string) => lineColor(layerId, mode, this.map.getContainer());
		this.map.addSource(SOURCE_ID, {
			type: 'geojson',
			data: { type: 'FeatureCollection', features: [] }
		});
		this.map.addLayer({
			id: 'route-alternatives-casing',
			type: 'line',
			source: SOURCE_ID,
			layout: LINE_LAYOUT,
			paint: {
				'line-color': color('route-alternatives-casing'),
				'line-width': widthByZoom(5, 12, 19),
				'line-opacity': 0
			}
		});
		this.map.addLayer({
			id: 'route-alternatives-line',
			type: 'line',
			source: SOURCE_ID,
			layout: LINE_LAYOUT,
			paint: {
				'line-color': color('route-alternatives-line'),
				'line-width': widthByZoom(3, 8, 13),
				'line-opacity': 0
			}
		});
		this.map.addLayer({
			id: HIT_LAYER_ID,
			type: 'line',
			source: SOURCE_ID,
			layout: LINE_LAYOUT,
			paint: {
				'line-color': color(HIT_LAYER_ID),
				'line-width': HIT_WIDTH_PX,
				'line-opacity': 0
			}
		});
		this.map.on('click', HIT_LAYER_ID, (event) => this.handleLineClick(event));
		this.map.on('mouseenter', HIT_LAYER_ID, () => this.setCursor('pointer'));
		this.map.on('mouseleave', HIT_LAYER_ID, () => this.setCursor(''));
	}

	setEnabled(enabled: boolean): void {
		this.enabled = enabled;
		if (!enabled) this.clear();
	}

	render(options: RouteData[], selectedIndex: number, reveal = false): void {
		const selected = options[selectedIndex];
		const others =
			this.enabled && selected
				? options
						.map((option, routeIndex) => ({ option, routeIndex }))
						.filter(({ routeIndex }) => routeIndex !== selectedIndex)
				: [];
		const fade = reveal && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		for (const [layer, opacity] of [
			['route-alternatives-casing', 0.3],
			['route-alternatives-line', 0.8]
		] as const) {
			if (!this.map.getLayer(layer)) continue;
			this.map.setPaintProperty(layer, 'line-opacity-transition', { duration: fade ? FADE_MS : 0 });
			this.map.setPaintProperty(layer, 'line-opacity', others.length ? opacity : 0);
		}
		this.paths = others.map(({ option }) => option.coords);
		(this.map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined)?.setData({
			type: 'FeatureCollection',
			features: others.map(({ option, routeIndex }) => ({
				type: 'Feature' as const,
				properties: { routeIndex },
				geometry: { type: 'LineString' as const, coordinates: toLineCoords(option.coords) }
			}))
		});
		this.labels.forEach((label) => label.remove());
		this.labels = others.map(({ option, routeIndex }) =>
			this.createLabel(option, selected, routeIndex)
		);
		if (fade) {
			for (const label of this.labels) {
				label
					.getElement()
					.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease-out' });
			}
		}
	}

	clear(): void {
		this.render([], 0);
	}

	destroy(): void {
		this.labels.forEach((label) => label.remove());
		this.labels = [];
	}

	private createLabel(option: RouteData, selected: RouteData, routeIndex: number) {
		const button = document.createElement('button');
		const difference = durationDifference(option, selected);
		button.type = 'button';
		button.className = 'map-route-option-label';
		button.textContent = difference;
		button.setAttribute('aria-label', `Escolher esta rota, ${difference}`);
		button.addEventListener('click', (event) => {
			event.stopPropagation();
			this.onSelect(routeIndex);
		});
		return new maplibregl.Marker({ element: button })
			.setLngLat(toLngLat(divergencePoint(option.coords, selected.coords)))
			.addTo(this.map);
	}

	private handleLineClick(event: maplibregl.MapLayerMouseEvent): void {
		const onSelectedRoute = this.map.queryRenderedFeatures(event.point, {
			layers: [SELECTED_ROUTE_LAYER_ID]
		});
		if (onSelectedRoute.length > 0) return;
		const routeIndex = event.features?.[0]?.properties?.routeIndex;
		if (typeof routeIndex === 'number') this.onSelect(routeIndex);
	}

	private setCursor(cursor: string): void {
		this.map.getCanvas().style.cursor = cursor;
	}
}
