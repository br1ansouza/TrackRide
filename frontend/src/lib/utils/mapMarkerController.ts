import * as maplibregl from 'maplibre-gl';
import type { RouteStopEntry } from '#lib/types/routeStop.js';
import type { LatLng } from '#lib/services/routing.js';
import { haversineM, toLngLat } from '#lib/utils/mapHelpers.js';
import { stopColor } from '#lib/utils/stopColors.js';
import { stopIcon } from '#lib/utils/stopIcons.js';
import {
	createEndpointMarker,
	createRiderMarker,
	createStopMarker,
	setMarkerHidden,
	setRiderAccuracy,
	setRiderNavigating,
	type MarkerVisual
} from '#lib/utils/mapMarkers.js';

interface ManagedMarker {
	marker: maplibregl.Marker;
	visual: MarkerVisual;
}

const ORIGIN_HIDE_RADIUS_M = 50;

export class MapMarkerController {
	private rider: ManagedMarker | null = null;
	private origin: ManagedMarker | null = null;
	private originPoint: LatLng | null = null;
	private routeMarkers: ManagedMarker[] = [];
	private stopMarkers: ManagedMarker[] = [];
	private navigating = false;
	constructor(private map: maplibregl.Map) {}

	private create(
		visual: MarkerVisual,
		coords: LatLng,
		options: maplibregl.MarkerOptions = {}
	): ManagedMarker {
		const marker = new maplibregl.Marker({
			subpixelPositioning: true,
			...options,
			element: visual.element
		})
			.setLngLat(toLngLat(coords))
			.addTo(this.map);
		return { marker, visual };
	}

	private remove(entry: ManagedMarker | null): void {
		if (!entry) return;
		entry.visual.destroy();
		entry.marker.remove();
	}

	private ensureRider(coords: LatLng): ManagedMarker {
		if (this.rider) return this.rider;
		const visual = createRiderMarker();
		setRiderNavigating(visual.element, this.navigating);
		this.rider = this.create(visual, coords, {
			rotationAlignment: 'map',
			pitchAlignment: 'map'
		});
		return this.rider;
	}

	updateRider(coords: LatLng, accuracyM: number | null): void {
		const rider = this.ensureRider(coords);
		setRiderAccuracy(rider.visual.element, accuracyM);
		if (this.navigating) return;
		rider.marker.setLngLat(toLngLat(coords));
	}

	updateOriginVisibility(userPosition: LatLng): void {
		if (!this.origin || !this.originPoint) return;
		setMarkerHidden(
			this.origin.visual.element,
			haversineM(userPosition, this.originPoint) < ORIGIN_HIDE_RADIUS_M
		);
	}

	placeEndpoints(originCoords: LatLng, destinationCoords: LatLng): void {
		this.origin = this.create(createEndpointMarker('origin'), originCoords, { anchor: 'bottom' });
		this.origin.marker.setPopup(new maplibregl.Popup().setText('Início'));
		const destination = this.create(createEndpointMarker('destination'), destinationCoords, {
			anchor: 'bottom'
		});
		destination.marker.setPopup(new maplibregl.Popup().setText('Destino'));
		this.originPoint = originCoords;
		this.routeMarkers = [this.origin, destination];
	}

	showStops(stops: RouteStopEntry[]): void {
		this.stopMarkers.forEach((entry) => this.remove(entry));
		this.stopMarkers = stops.map((stop) => {
			const colors = stopColor(stop.stopType);
			const entry = this.create(
				createStopMarker(stopIcon(stop.stopType), colors.marker),
				stop.coords
			);
			entry.marker.setPopup(new maplibregl.Popup().setText(stop.name));
			return entry;
		});
	}

	clearRoute(): void {
		this.routeMarkers.forEach((entry) => this.remove(entry));
		this.stopMarkers.forEach((entry) => this.remove(entry));
		this.routeMarkers = [];
		this.stopMarkers = [];
		this.origin = null;
		this.originPoint = null;
	}

	setNavigating(active: boolean): void {
		this.navigating = active;
		if (this.rider) setRiderNavigating(this.rider.visual.element, active);
		if (active) return;
		this.rider?.marker.setRotation(0);
	}

	moveRider(coords: LatLng, bearing: number): void {
		const { marker } = this.ensureRider(coords);
		marker.setLngLat(toLngLat(coords));
		if (marker.getRotation() !== bearing) marker.setRotation(bearing);
	}

	destroy(): void {
		this.clearRoute();
		this.remove(this.rider);
		this.rider = null;
	}
}
