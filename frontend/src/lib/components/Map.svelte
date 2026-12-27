<script lang="ts">
	import { onMount } from 'svelte';
	import * as maplibregl from 'maplibre-gl';
	import 'maplibre-gl/dist/maplibre-gl.css';
	import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import type { RouteStopEntry } from '#lib/types/routeStop.js';
	import type { ThemeMode } from '#lib/stores/theme.svelte.js';
	import {
		conditionsColor,
		lineColor,
		withOverlays,
		type ConditionKind
	} from '#lib/utils/mapTheme.js';
	import { isStandaloneBuild } from '#lib/utils/platform.js';
	import { safeTop } from '#lib/utils/safeArea.js';
	import {
		toLngLat,
		toLineCoords,
		boundsFromCoords,
		closestRouteIndex
	} from '#lib/utils/mapHelpers.js';
	import {
		fetchRoute,
		fetchRoutes,
		type RoutePlan,
		type LatLng,
		type RouteData
	} from '#lib/services/routing.js';
	import type { WeatherPoint } from '#lib/services/weather.js';
	import { fetchRoadPois } from '#lib/services/gateway.js';
	import { roadPoisOnRoute } from '#lib/utils/roadPoiFilter.js';
	import { roadPoiArea, type RoadPoi } from '#lib/services/external/overpass.js';
	import { classifyPoint } from '#lib/services/alerts.js';
	import { toaster } from '#lib/stores/toaster.js';
	import { watchPosition, clearWatch, getLastPosition } from '#lib/services/geolocation.js';
	import { registerOfflineProtocol, prepareMapStyle } from '#lib/services/offlineTiles.js';
	import {
		NavigationMotion,
		interpolatePosition,
		turnDelta,
		type NavigationFix
	} from '#lib/utils/navigationMotion.js';
	import { MapMarkerController } from '#lib/utils/mapMarkerController.js';
	import { MapRouteAlternatives } from '#lib/utils/mapRouteAlternatives.js';
	import { registerRoadPoiIcons, roadPoiPriority } from '#lib/utils/mapPoiIcons.js';

	let {
		controlsVisible = true,
		recordControl = false,
		remaining = null,
		theme = 'dark',
		onAlternativeSelect,
		onRoadPois
	}: {
		controlsVisible?: boolean;
		recordControl?: boolean;
		remaining?: number | null;
		theme?: ThemeMode;
		onRoadPois?: (pois: RoadPoi[]) => void;
		onAlternativeSelect?: (routeIndex: number) => void;
	} = $props();

	let mapContainer: HTMLDivElement;
	let distanceLabel: HTMLDivElement;
	let map = $state<maplibregl.Map | null>(null);
	let resolveReady: () => void;
	const mapReady = new Promise<void>((resolve) => {
		resolveReady = resolve;
	});
	let hasInitialPosition = false;
	let gpsLoading = $state(true);
	let markerController: MapMarkerController | null = null;

	const GPS_LOADING_TIMEOUT_MS = 20000;
	const LINE_LAYOUT = { 'line-cap': 'round', 'line-join': 'round' } as const;
	const NAV_ZOOM_BY_KMH: [number, number][] = [
		[0, 18],
		[30, 17.2],
		[60, 16.4],
		[90, 15.8],
		[120, 15.2]
	];
	const NAV_PITCH_BY_KMH: [number, number][] = [
		[0, 60],
		[60, 55],
		[120, 48]
	];

	const RECENTER_MS = 750;
	// Android reports reduced motion when its animation scales are zero.
	// Keep spatial context only for the two explicit pre-ride camera controls.
	const PLANNING_ZOOM = {
		essential: isStandaloneBuild,
		duration: 1050,
		easing: (t: number) => t * t * (3 - 2 * t)
	};
	const TRAIL_BATCH = 16;
	let following = true;
	let motion: NavigationMotion | null = null;
	let animation = 0;
	let recenter: {
		start: number;
		center: LatLng;
		bearing: number;
		pitch: number;
		zoom: number;
	} | null = null;
	let trail: SVGPolylineElement;
	let trailStart = 0;
	let trailPath: LatLng[] = [];
	const FIT_PADDING_WITH_ALTERNATIVES = { top: 130, bottom: 130, left: 40, right: 40 };

	let navigating = $state(false);
	let drawnRouteCoords: LatLng[] = [];
	let routeAlternatives: MapRouteAlternatives | null = null;
	let drawVersion = 0;
	const ROAD_POI_ZOOM = 13;
	const STREET_ZOOM = 16;
	let roadArea = '';
	let roadRetryAt = 0;
	let roadVersion = 0;
	let appliedTheme: ThemeMode = 'dark';
	let missingBase = false;
	let themeVersion = 0;

	function widthByZoom(
		near: number,
		mid: number,
		far: number
	): maplibregl.DataDrivenPropertyValueSpecification<number> {
		return ['interpolate', ['linear'], ['zoom'], 10, near, 15, mid, 18, far];
	}

	function interpolateBySpeed(table: [number, number][], kmh: number): number {
		if (kmh <= table[0][0]) return table[0][1];
		for (let i = 1; i < table.length; i++) {
			const [speedAt, value] = table[i];
			if (kmh > speedAt) continue;
			const [prevSpeed, prevValue] = table[i - 1];
			const t = (kmh - prevSpeed) / (speedAt - prevSpeed);
			return prevValue + t * (value - prevValue);
		}
		return table[table.length - 1][1];
	}

	let weatherMarkerEls: maplibregl.Marker[] = [];
	let weatherStep = 0;
	let trackedSourceAdded = false;

	const emptyLine = () => ({
		type: 'Feature' as const,
		properties: {},
		geometry: { type: 'LineString' as const, coordinates: [] as [number, number][] }
	});

	const emptyCollection = () => ({ type: 'FeatureCollection' as const, features: [] });

	function clearRouteConditions() {
		roadVersion++;
		roadArea = '';
		onRoadPois?.([]);
		roadRetryAt = 0;
		(map?.getSource('conditions') as maplibregl.GeoJSONSource | undefined)?.setData(
			emptyCollection()
		);
		(map?.getSource('road-pois') as maplibregl.GeoJSONSource | undefined)?.setData(
			emptyCollection()
		);
		weatherMarkerEls.forEach((m) => m.remove());
		weatherMarkerEls = [];
	}

	onMount(() => {
		maplibregl.setWorkerUrl(mapWorkerUrl);
		registerOfflineProtocol();

		let disposed = false;
		let cleanup: (() => void) | null = null;

		(async () => {
			const { style, mode, missingBase: missing } = await prepareMapStyle(theme);
			missingBase = !!missing;
			if (disposed) return;
			appliedTheme = mode;

			const lastPos = getLastPosition();
			map = new maplibregl.Map({
				container: mapContainer,
				style,
				center: lastPos ? toLngLat(lastPos) : [-51.9253, -14.235],
				zoom: lastPos ? 13 : 4,
				locale: { 'AttributionControl.ToggleAttribution': 'Créditos do mapa' },
				attributionControl: false
			});
			markerController = new MapMarkerController(map);
			markerController.setNavigating(navigating);
			routeAlternatives = new MapRouteAlternatives(map, (routeIndex) =>
				onAlternativeSelect?.(routeIndex)
			);
			routeAlternatives.setEnabled(!navigating);
			map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
			map.once('load', collapseCredits);
			map.once('style.load', () => {
				addEmptySources();
				resolveReady();
			});
			map.on('zoom', updateWeatherVisibility);
			map.on('move', renderTrail);
			map.on('moveend', () => checkRoadArea());

			const resizeObserver = new ResizeObserver(() => map?.resize());
			resizeObserver.observe(mapContainer);

			const gpsTimeout = setTimeout(() => {
				gpsLoading = false;
			}, GPS_LOADING_TIMEOUT_MS);
			watchPosition({
				onPosition(fix) {
					if (!map) return;
					const coords = fix.coords;
					gpsLoading = false;
					clearTimeout(gpsTimeout);
					markerController?.updateRider(coords, fix.accuracyM);
					markerController?.updateOriginVisibility(coords);
					if (!hasInitialPosition && !navigating && !drawnRouteCoords.length) {
						map.flyTo({ center: toLngLat(coords), zoom: 13 });
						hasInitialPosition = true;
					}
				},
				onError(msg) {
					gpsLoading = false;
					toaster.warning({ title: 'Localização indisponível', description: msg });
				}
			});

			cleanup = () => {
				clearTimeout(gpsTimeout);
				roadVersion++;
				resizeObserver.disconnect();
				resetMotion();
				clearWatch();
				markerController?.destroy();
				markerController = null;
				routeAlternatives?.destroy();
				routeAlternatives = null;
				weatherMarkerEls.forEach((marker) => marker.remove());
				map?.remove();
			};
		})();

		return () => {
			disposed = true;
			cleanup?.();
		};
	});

	async function applyTheme(mode: ThemeMode, retry = false) {
		await mapReady;
		if (!map || (mode === appliedTheme && !retry)) return;
		const version = ++themeVersion;
		const prepared = await prepareMapStyle(mode);
		if (!map || version !== themeVersion) return;
		if (prepared.missingBase && retry) return;
		if (prepared.mode !== mode || (prepared.missingBase && !missingBase)) {
			toaster.warning({
				title: 'Mapa claro indisponível',
				description: 'Conecte-se à internet uma vez para baixar o mapa claro.'
			});
			return;
		}
		missingBase = !!prepared.missingBase;
		appliedTheme = mode;
		const scope = map.getContainer();
		map.setStyle(prepared.style, {
			transformStyle: (previous, next) => withOverlays(previous, next, mode, scope)
		});
		map.once('styledata', () => {
			if (map) registerRoadPoiIcons(map);
		});
	}

	$effect(() => {
		void applyTheme(theme);
	});

	function addEmptySources() {
		if (!map) return;
		const scope = map.getContainer();
		const color = (layerId: string) => lineColor(layerId, appliedTheme, scope);
		routeAlternatives?.addLayers(appliedTheme);
		map.addSource('route', { type: 'geojson', data: emptyLine() });
		map.addLayer({
			id: 'route-casing',
			type: 'line',
			source: 'route',
			layout: LINE_LAYOUT,
			paint: {
				'line-color': color('route-casing'),
				'line-width': widthByZoom(8, 16, 25),
				'line-opacity': 0.85
			}
		});
		map.addLayer({
			id: 'route-line',
			type: 'line',
			source: 'route',
			layout: LINE_LAYOUT,
			paint: {
				'line-color': color('route-line'),
				'line-width': widthByZoom(4, 10, 17),
				'line-opacity': 0.95
			}
		});
		map.addSource('conditions', {
			type: 'geojson',
			data: { type: 'FeatureCollection', features: [] }
		});
		map.addLayer({
			id: 'conditions-line',
			type: 'line',
			source: 'conditions',
			layout: LINE_LAYOUT,
			paint: {
				'line-color': conditionsColor(appliedTheme, scope),
				'line-width': widthByZoom(3, 7, 12),
				'line-opacity': ['get', 'opacity']
			}
		});
		map.addSource('approach', { type: 'geojson', data: emptyLine() });
		map.addLayer({
			id: 'approach-line',
			type: 'line',
			source: 'approach',
			layout: LINE_LAYOUT,
			paint: {
				'line-color': color('approach-line'),
				'line-width': widthByZoom(3, 7, 11),
				'line-opacity': 0.8,
				'line-dasharray': [2, 3]
			}
		});
		map.addSource('road-pois', {
			type: 'geojson',
			data: { type: 'FeatureCollection', features: [] }
		});
		registerRoadPoiIcons(map);
		map.addLayer({
			id: 'road-pois-symbol',
			type: 'symbol',
			source: 'road-pois',
			minzoom: ROAD_POI_ZOOM,
			layout: {
				'icon-image': ['concat', 'road-poi-', ['get', 'kind']],
				'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 0.58, 18, 0.9],
				'icon-allow-overlap': false,
				'icon-ignore-placement': false,
				'symbol-sort-key': ['get', 'priority']
			}
		});
		map.addSource('tracked', { type: 'geojson', data: emptyCollection() });
		map.addLayer({
			id: 'tracked-line',
			type: 'line',
			source: 'tracked',
			layout: LINE_LAYOUT,
			paint: {
				'line-color': color('tracked-line'),
				'line-width': widthByZoom(3, 6, 9),
				'line-opacity': 0.95
			}
		});
		trackedSourceAdded = true;
	}

	export function clearRoute() {
		if (!map) return;
		drawVersion++;
		drawnRouteCoords = [];
		(map.getSource('route') as maplibregl.GeoJSONSource | undefined)?.setData(emptyLine());
		(map.getSource('approach') as maplibregl.GeoJSONSource | undefined)?.setData(emptyLine());
		routeAlternatives?.clear();
		clearRouteConditions();
		markerController?.clearRoute();
	}

	function placeRouteMarkers(originCoords: LatLng, destCoords: LatLng) {
		markerController?.placeEndpoints(originCoords, destCoords);
		const lastPosition = getLastPosition();
		if (lastPosition) markerController?.updateOriginVisibility(lastPosition);
	}

	function renderRouteLine(
		originCoords: LatLng,
		destCoords: LatLng,
		routeData: RouteData,
		skipFit: boolean
	): boolean {
		const src = map?.getSource('route') as maplibregl.GeoJSONSource | undefined;
		if (!map || !src) return false;
		src.setData({
			type: 'Feature',
			properties: {},
			geometry: { type: 'LineString', coordinates: toLineCoords(routeData.coords) }
		});
		drawnRouteCoords = routeData.coords;
		if (skipFit && navigating) checkRoadArea(true);
		else if (drawnRouteCoords.length >= 2) void loadRoadArea(drawnRouteCoords[0]);
		if (!skipFit)
			map.fitBounds(boundsFromCoords([originCoords, destCoords, ...routeData.coords]), {
				padding: 40
			});
		return true;
	}

	export async function drawRoute(
		originCoords: LatLng,
		destCoords: LatLng,
		waypoints: LatLng[] = [],
		skipFit = false,
		bearingDeg: number | null = null
	): Promise<RouteData | null> {
		await mapReady;
		if (!map) return null;
		const version = ++drawVersion;
		const routeData = await fetchRoute(originCoords, destCoords, waypoints, { bearingDeg });
		if (!routeData || version !== drawVersion) return null;
		clearRoute();
		placeRouteMarkers(originCoords, destCoords);
		return renderRouteLine(originCoords, destCoords, routeData, skipFit) ? routeData : null;
	}

	export async function drawRouteOptions(
		originCoords: LatLng,
		destCoords: LatLng,
		waypoints: LatLng[],
		signal: AbortSignal
	): Promise<RoutePlan | null> {
		await mapReady;
		if (!map) return null;
		clearRoute();
		const version = drawVersion;
		placeRouteMarkers(originCoords, destCoords);
		const plan = await fetchRoutes(originCoords, destCoords, waypoints, signal);
		const { options } = plan;
		if (signal.aborted || options.length === 0 || version !== drawVersion) return null;
		if (!renderRouteLine(originCoords, destCoords, options[0], true)) return null;
		routeAlternatives?.render(options, 0);
		fitRoute(false);
		return plan;
	}

	export function revealAlternatives(options: RouteData[], selectedIndex: number) {
		routeAlternatives?.render(options, selectedIndex, true);
	}

	export function showRouteOption(options: RouteData[], selectedIndex: number) {
		const selected = options[selectedIndex];
		const src = map?.getSource('route') as maplibregl.GeoJSONSource | undefined;
		if (!selected || !src) return;
		clearRouteConditions();
		src.setData({
			type: 'Feature',
			properties: {},
			geometry: { type: 'LineString', coordinates: toLineCoords(selected.coords) }
		});
		drawnRouteCoords = selected.coords;
		checkRoadArea(true);
		routeAlternatives?.render(options, selectedIndex);
	}

	export function hideRouteAlternatives() {
		routeAlternatives?.clear();
	}

	export async function drawStoredRoute(
		originCoords: LatLng,
		destCoords: LatLng,
		routeData: RouteData
	): Promise<void> {
		await mapReady;
		if (!map) return;
		clearRoute();
		placeRouteMarkers(originCoords, destCoords);
		renderRouteLine(originCoords, destCoords, routeData, false);
	}

	export function showStopMarkers(stops: RouteStopEntry[]) {
		markerController?.showStops(stops);
	}

	export function showRouteConditions(routeCoords: LatLng[], points: WeatherPoint[]) {
		if (!map || points.length < 2) return;
		const indices = points.map((p) => closestRouteIndex(routeCoords, p.coords));
		const features: {
			type: 'Feature';
			properties: Record<string, unknown>;
			geometry: { type: 'LineString'; coordinates: [number, number][] };
		}[] = [];
		for (let i = 0; i < points.length - 1; i++) {
			const alerts = classifyPoint(points[i]);
			if (alerts.length === 0) continue;
			const segment = routeCoords.slice(indices[i], indices[i + 1] + 1);
			if (segment.length < 2) continue;
			const weatherAlerts = alerts.filter((a) => a.type !== 'night');
			const isNight = alerts.some((a) => a.type === 'night');
			if (weatherAlerts.length > 0) {
				const kind: ConditionKind = weatherAlerts.some((a) => a.severity === 'danger')
					? 'danger'
					: 'alert';
				features.push({
					type: 'Feature',
					properties: { kind, opacity: 0.9 },
					geometry: { type: 'LineString', coordinates: toLineCoords(segment) }
				});
			} else if (isNight) {
				features.push({
					type: 'Feature',
					properties: { kind: 'night' satisfies ConditionKind, opacity: 0.5 },
					geometry: { type: 'LineString', coordinates: toLineCoords(segment) }
				});
			}
		}
		(map.getSource('conditions') as maplibregl.GeoJSONSource | undefined)?.setData({
			type: 'FeatureCollection',
			features
		});
	}

	export function showWeatherMarkers(points: WeatherPoint[]) {
		if (!map) return;
		weatherMarkerEls.forEach((m) => m.remove());
		weatherStep = 0;
		weatherMarkerEls = points.map((p) => {
			const el = document.createElement('div');
			el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;background:rgba(0,0,0,0.6);border-radius:8px;padding:8px 16px 12px;pointer-events:none;"><img src="https://openweathermap.org/img/wn/${p.icon}.png" width="24" height="24" alt="${p.description}"/><span style="color:#fff;font-size:10px;font-weight:700;line-height:1;">${p.temp}°C</span><span style="color:#fff;font-size:9px;opacity:0.8;line-height:1;margin-top:2px;text-transform:capitalize;">${p.description}</span></div>`;
			return new maplibregl.Marker({ element: el, subpixelPositioning: true })
				.setLngLat(toLngLat(p.coords))
				.addTo(map!);
		});
		updateWeatherVisibility();
	}

	function updateWeatherVisibility() {
		if (!map || weatherMarkerEls.length === 0) return;
		const zoom = map.getZoom();
		const total = weatherMarkerEls.length;
		const step =
			zoom >= STREET_ZOOM
				? -1
				: zoom >= 11
					? 1
					: zoom >= 9
						? Math.ceil(total / 8)
						: zoom >= 7
							? Math.ceil(total / 4)
							: Math.ceil(total / 2);
		if (step === weatherStep) return;
		weatherStep = step;
		weatherMarkerEls.forEach((m, i) => {
			m.getElement().style.display =
				step > 0 && (i === 0 || i === total - 1 || i % step === 0) ? '' : 'none';
		});
	}

	export function fitRoute(manual = true) {
		const overview = drawnRouteCoords.length ? drawnRouteCoords : navigating ? trailPath : [];
		if (!map || overview.length < 2) return;
		following = false;
		recenter = null;
		map.fitBounds(boundsFromCoords([...overview, ...(routeAlternatives?.coords ?? [])]), {
			...(manual && !navigating ? PLANNING_ZOOM : {}),
			padding: routeAlternatives?.visible ? FIT_PADDING_WITH_ALTERNATIVES : 40,
			bearing: 0,
			pitch: 0
		});
	}

	export function zoomStreet() {
		if (!map) return;
		const last = getLastPosition();
		map.flyTo({
			...PLANNING_ZOOM,
			center: last ? toLngLat(last) : map.getCenter(),
			zoom: 18
		});
	}

	function checkRoadArea(force = false) {
		if (!map || drawnRouteCoords.length < 2) return;
		if (navigating && motion) {
			if (force) void loadRoadArea(motion.frame.position);
			return;
		}
		if (map.getZoom() < ROAD_POI_ZOOM) {
			if (force) void loadRoadArea(drawnRouteCoords[0]);
			return;
		}
		const center = map.getCenter().wrap();
		void loadRoadArea([center.lat, center.lng]);
	}

	async function loadRoadArea(center: LatLng) {
		const area = roadPoiArea(...center);
		if (area === roadArea && Date.now() < roadRetryAt) return;
		roadArea = area;
		roadRetryAt = Infinity;
		const version = ++roadVersion;
		const pois = await fetchRoadPois(area);
		if (version !== roadVersion) return;
		if (!pois) {
			roadRetryAt = Date.now() + 30000;
			return;
		}
		showRoadPois(roadPoisOnRoute(pois, drawnRouteCoords, area));
	}

	function showRoadPois(pois: RoadPoi[]) {
		onRoadPois?.(pois);
		const source = map?.getSource('road-pois') as maplibregl.GeoJSONSource | undefined;
		if (!source) return;
		source.setData({
			type: 'FeatureCollection',
			features: pois.map((poi) => ({
				type: 'Feature' as const,
				properties: { kind: poi.kind, priority: roadPoiPriority(poi.kind) },
				geometry: { type: 'Point' as const, coordinates: [poi.lon, poi.lat] }
			}))
		});
	}

	// Keep only the live end of the line in screen space. Upload completed
	// sections to MapLibre in batches instead of re-tiling the trip every frame.
	function renderTrail() {
		if (!map || !motion) return;
		// Use the animated rider coordinates but keep the label upright as the map turns.
		if (remaining !== null && distanceLabel) {
			const { x, y } = map.project(toLngLat(motion.frame.position));
			distanceLabel.style.transform = `translate3d(${x + 23}px,${y}px,0) translateY(-50%)`;
		}
		if (!trailPath.length) return;
		const { passed, position } = motion.frame;
		if (passed - trailStart > TRAIL_BATCH && trackedSourceAdded) {
			const coordinates = toLineCoords(trailPath.slice(trailStart, passed));
			void (map.getSource('tracked') as maplibregl.GeoJSONSource).updateData({
				add: [
					{
						id: trailStart,
						type: 'Feature',
						properties: {},
						geometry: { type: 'LineString', coordinates }
					}
				]
			});
			trailStart = passed - 1;
		}
		const points = trailPath.slice(trailStart, passed);
		if (passed < trailPath.length) points.push(position);
		trail.setAttribute(
			'points',
			points
				.map((point) => {
					const { x, y } = map!.project(toLngLat(point));
					return x + ',' + y;
				})
				.join(' ')
		);
		trail.setAttribute('stroke-width', String(Math.min(9, Math.max(3, map.getZoom() - 9))));
	}

	function resetMotion() {
		cancelAnimationFrame(animation);
		animation = 0;
		motion = null;
		recenter = null;
		trailStart = 0;
		trailPath = [];
		trail?.removeAttribute('points');
		distanceLabel?.style.removeProperty('transform');
	}

	function collapseCredits() {
		const credits = mapContainer.querySelector<HTMLDetailsElement>('.maplibregl-ctrl-attrib');
		if (credits?.classList.contains('maplibregl-compact-show')) {
			credits.open = false;
			credits.classList.remove('maplibregl-compact-show');
		}
	}

	export function setNavigating(active: boolean) {
		if (active) collapseCredits();
		navigating = active;
		following = active;
		if (!active) resetMotion();
		routeAlternatives?.setEnabled(!active);
		markerController?.setNavigating(active);
	}

	function animateRide(now: number) {
		animation = 0;
		if (!map || !motion) return;
		const moving = motion.advance(now);
		const { position, bearing, speedKmh } = motion.frame;
		if (following) {
			const zoom = interpolateBySpeed(NAV_ZOOM_BY_KMH, speedKmh);
			const pitch = interpolateBySpeed(NAV_PITCH_BY_KMH, speedKmh);
			if (recenter) {
				const t = Math.max(0, Math.min(1, (now - recenter.start) / RECENTER_MS));
				const k = t * t * (3 - 2 * t);
				map.jumpTo({
					center: toLngLat(interpolatePosition(recenter.center, position, k)),
					bearing: recenter.bearing + turnDelta(recenter.bearing, bearing) * k,
					zoom: recenter.zoom + (zoom - recenter.zoom) * k,
					pitch: recenter.pitch + (pitch - recenter.pitch) * k
				});
				if (t === 1) recenter = null;
			} else {
				map.jumpTo({ center: toLngLat(position), bearing, zoom, pitch });
			}
		} else {
			renderTrail();
		}
		markerController?.moveRider(position, bearing);
		if (moving || recenter) animation = requestAnimationFrame(animateRide);
	}

	export function recenterRider() {
		if (!map) return;
		following = true;
		const { lat, lng } = map.getCenter();
		recenter = {
			start: performance.now(),
			center: [lat, lng],
			bearing: map.getBearing(),
			pitch: map.getPitch(),
			zoom: map.getZoom()
		};
		if (!animation) animation = requestAnimationFrame(animateRide);
	}

	export function updateNavigation(fix: NavigationFix) {
		if (!map) return;
		gpsLoading = false;
		hasInitialPosition = true;
		trailPath = fix.path;
		if (drawnRouteCoords.length >= 2) void loadRoadArea(fix.position);
		if (document.hidden) {
			// A suspended WebView can still receive GPS. Resume at the latest fix.
			motion = new NavigationMotion(fix);
		} else if (!motion) {
			motion = new NavigationMotion(fix);
			if (following) recenterRider();
		} else {
			motion.update(fix, performance.now());
		}
		if (!animation) animation = requestAnimationFrame(animateRide);
	}

	export function drawApproachRoute(coords: LatLng[]) {
		if (!map || coords.length < 2) return;
		(map.getSource('approach') as maplibregl.GeoJSONSource | undefined)?.setData({
			type: 'Feature',
			properties: {},
			geometry: { type: 'LineString', coordinates: toLineCoords(coords) }
		});
	}

	export function clearApproachRoute() {
		if (!map) return;
		(map.getSource('approach') as maplibregl.GeoJSONSource | undefined)?.setData(emptyLine());
	}

	export function reloadBaseTiles() {
		if (!map) return;
		if (Number.isFinite(roadRetryAt)) {
			roadRetryAt = 0;
			checkRoadArea(true);
		}
		if (missingBase) {
			void applyTheme(theme, true);
			return;
		}
		for (const [sourceId, source] of Object.entries(map.getStyle().sources)) {
			if (source.type === 'vector' || source.type === 'raster' || source.type === 'raster-dem') {
				map.refreshTiles(sourceId);
			}
		}
		map.triggerRepaint();
	}

	export function clearTracking() {
		resetMotion();
		if (!map || !trackedSourceAdded) return;
		(map.getSource('tracked') as maplibregl.GeoJSONSource).setData(emptyCollection());
		map.easeTo({ bearing: 0, pitch: 0, duration: 500 });
	}
</script>

<div class="relative h-full w-full overflow-clip">
	<div
		bind:this={mapContainer}
		class="theme-fixed-dark h-full w-full rounded-lg"
		class:navigating
		class:hide-controls={!controlsVisible}
		class:record-visible={recordControl}
		style="min-height: 100%;"
	></div>
	<svg class="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
		<polyline
			class="ride-trail"
			bind:this={trail}
			fill="none"
			stroke={theme === 'dark' ? 'var(--color-ride-safe-500)' : 'var(--color-ride-safe-700)'}
			stroke-linecap="round"
			stroke-linejoin="round"
			opacity="0.95"
		/>
	</svg>
	<div class="distance-label" bind:this={distanceLabel} hidden={!navigating || remaining === null}>
		{#if remaining !== null}
			Faltam {remaining < 1000
				? Math.round(remaining) + ' m'
				: (remaining / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' km'}
		{/if}
	</div>
	{#if gpsLoading && !navigating}
		<div
			class="pointer-events-none absolute inset-x-0 z-[600] flex justify-center"
			style="top: {safeTop};"
		>
			<div
				class="flex items-center gap-2 rounded-full bg-surface-900/90 px-4 py-2 shadow-lg backdrop-blur-sm"
			>
				<div
					class="h-4 w-4 animate-spin rounded-full border-2 border-surface-400 border-t-primary-400"
				></div>
				<span class="text-sm text-surface-300">Localizando…</span>
			</div>
		</div>
	{/if}
</div>

<style>
	.distance-label {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 3;
		transform: translateX(-110%);
		background: color-mix(in srgb, var(--color-surface-900) 96%, transparent);
		color: var(--color-ink);
		box-shadow: 0 1px 5px #0003;
		padding: 5px 10px;
		border-radius: 999px;
		white-space: nowrap;
		font-size: 13px;
		line-height: 1.2;
		font-weight: 650;
		font-variant-numeric: tabular-nums;
		pointer-events: none;
	}

	.theme-fixed-dark :global(.maplibregl-ctrl-bottom-left) {
		bottom: calc(58px + env(safe-area-inset-bottom));
		left: env(safe-area-inset-left);
	}
	.record-visible :global(.maplibregl-ctrl-bottom-left) {
		inset: auto env(safe-area-inset-right) env(safe-area-inset-bottom) auto;
	}
	.theme-fixed-dark
		:global(.maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show)) {
		background: transparent;
	}
	.theme-fixed-dark :global(.maplibregl-ctrl-attrib-button) {
		background-size: 19px;
		background-position: center;
		background-repeat: no-repeat;
		background-color: transparent;
		filter: drop-shadow(0 0 2px white);
	}

	.hide-controls :global(.maplibregl-ctrl-attrib),
	.hide-controls :global(.maplibregl-ctrl) {
		display: none;
	}
	.navigating :global(.maplibregl-ctrl-bottom-left) {
		bottom: env(safe-area-inset-bottom);
	}
	.navigating :global(.maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show)) {
		margin: 0;
		padding: 0;
		width: 40px;
		height: 28px;
	}
	.navigating
		:global(.maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show)::after) {
		display: none;
	}
	.navigating
		:global(.maplibregl-compact:not(.maplibregl-compact-show) .maplibregl-ctrl-attrib-button) {
		width: 100%;
		height: 100%;
		background: none;
		filter: none;
	}
	.navigating
		:global(
			.maplibregl-compact:not(.maplibregl-compact-show) .maplibregl-ctrl-attrib-button::before
		) {
		content: 'Mapa ©';
		position: absolute;
		bottom: 0;
		left: 0;
		font:
			10px/16px system-ui,
			sans-serif;
		white-space: nowrap;
		padding: 0 2px;
		border-radius: 0 4px 0 0;
		background: #ffffffc9;
		color: #404040;
	}
	.navigating :global(.maplibregl-ctrl-attrib.maplibregl-compact-show) {
		margin: 0 0 80px;
		max-width: calc(100vw - 80px);
	}
</style>
