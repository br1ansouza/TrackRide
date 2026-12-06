import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { ThemeMode } from '#lib/stores/theme.svelte.js';
import { cssVar } from '#lib/utils/color.js';

type ThemeTokens = Record<ThemeMode, string>;
export type ConditionKind = 'danger' | 'alert' | 'night';

const CONDITIONS_LAYER_ID = 'conditions-line';

const LINE_TOKENS: Record<string, ThemeTokens> = {
	'route-casing': { dark: '--color-surface-950', light: '--color-ride-route-900' },
	'route-line': { dark: '--color-ride-route-300', light: '--color-ride-route-500' },
	'approach-line': { dark: '--color-ride-location-300', light: '--color-ride-location-500' },
	'tracked-line': { dark: '--color-ride-safe-500', light: '--color-ride-safe-700' },
	'route-alternatives-casing': { dark: '--color-surface-950', light: '--color-ride-route-900' },
	'route-alternatives-line': { dark: '--color-ride-route-100', light: '--color-ride-route-300' },
	'route-alternatives-hit': { dark: '--color-surface-950', light: '--color-surface-950' }
};

const CONDITION_TOKENS: Record<ConditionKind, ThemeTokens> = {
	danger: { dark: '--color-ride-danger-300', light: '--color-ride-danger-500' },
	alert: { dark: '--color-ride-alert-300', light: '--color-ride-alert-500' },
	night: { dark: '--color-ride-route-300', light: '--color-ride-route-900' }
};

export function lineColor(layerId: string, mode: ThemeMode, scope: Element): string {
	return cssVar(LINE_TOKENS[layerId][mode], scope);
}

export function conditionsColor(mode: ThemeMode, scope: Element): ExpressionSpecification {
	const color = (kind: ConditionKind) => cssVar(CONDITION_TOKENS[kind][mode], scope);
	return [
		'match',
		['get', 'kind'],
		'danger',
		color('danger'),
		'alert',
		color('alert'),
		color('night')
	];
}

function recolor(layer: LayerSpecification, mode: ThemeMode, scope: Element): LayerSpecification {
	if (layer.type !== 'line') return layer;
	if (layer.id === CONDITIONS_LAYER_ID)
		return { ...layer, paint: { ...layer.paint, 'line-color': conditionsColor(mode, scope) } };
	if (!(layer.id in LINE_TOKENS)) return layer;
	return { ...layer, paint: { ...layer.paint, 'line-color': lineColor(layer.id, mode, scope) } };
}

export function withOverlays(
	previous: StyleSpecification | undefined,
	next: StyleSpecification,
	mode: ThemeMode,
	scope: Element
): StyleSpecification {
	if (!previous) return next;
	const overlaySources = Object.fromEntries(
		Object.entries(previous.sources).filter(
			([id, source]) => source.type === 'geojson' && !(id in next.sources)
		)
	);
	const overlayLayers = previous.layers
		.filter((layer) => 'source' in layer && layer.source in overlaySources)
		.map((layer) => recolor(layer, mode, scope));
	return {
		...next,
		sources: { ...next.sources, ...overlaySources },
		layers: [...next.layers, ...overlayLayers]
	};
}
