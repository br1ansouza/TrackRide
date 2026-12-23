import { registerPlugin } from '@capacitor/core';
import type {
	BackgroundGeolocationPlugin,
	Location,
	CallbackError
} from '@capacitor-community/background-geolocation';
import type { LatLng } from './routing';

// Capacitor proxies expose arbitrary methods, including "then". Returning the
// proxy from an async function would leave the watcher waiting on a native then().
let bg: BackgroundGeolocationPlugin | undefined;
function backgroundPlugin(): BackgroundGeolocationPlugin {
	return (bg ??= registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation'));
}

export interface GeoFix {
	coords: LatLng;
	accuracyM: number | null;
	speedMs: number | null;
	bearingDeg: number | null;
	timestamp: number;
}

interface GeoCallbacks {
	onPosition: (fix: GeoFix) => void;
	onError: (message: string) => void;
}

interface PositionLike {
	timestamp: number;
	coords: {
		latitude: number;
		longitude: number;
		accuracy: number | null;
		speed: number | null;
		heading: number | null;
	};
}

function toFix(pos: PositionLike): GeoFix {
	return {
		coords: [pos.coords.latitude, pos.coords.longitude],
		accuracyM: pos.coords.accuracy,
		speedMs: pos.coords.speed,
		bearingDeg: pos.coords.heading,
		timestamp: pos.timestamp
	};
}

let watchId: string | number | null = null;
let bgWatcherId: string | null = null;
let backgroundWebWatchId: number | null = null;
let backgroundAssistId: string | null = null;
let backgroundGeneration = 0;

const NATIVE_WATCH_OPTIONS = {
	enableHighAccuracy: true,
	timeout: 30000,
	interval: 1000,
	minimumUpdateInterval: 1000,
	enableLocationFallback: true
};

const LAST_POSITION_KEY = 'trackride:last-position';
const LAST_POSITION_MAX_AGE_MS = 30 * 60 * 1000;

type StoredPosition = { coords: LatLng; savedAt: number };

function isLatLng(value: unknown): value is LatLng {
	return (
		Array.isArray(value) &&
		value.length === 2 &&
		Number.isFinite(value[0]) &&
		Number.isFinite(value[1])
	);
}

export function getLastPosition(maxAgeMs: number = LAST_POSITION_MAX_AGE_MS): LatLng | null {
	try {
		const raw = localStorage.getItem(LAST_POSITION_KEY);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
		const stored = parsed as Partial<StoredPosition>;
		if (!isLatLng(stored.coords) || typeof stored.savedAt !== 'number') return null;
		if (Date.now() - stored.savedAt > maxAgeMs) return null;
		return stored.coords;
	} catch {}
	return null;
}

function savePosition(coords: LatLng): void {
	const stored: StoredPosition = { coords, savedAt: Date.now() };
	try {
		localStorage.setItem(LAST_POSITION_KEY, JSON.stringify(stored));
	} catch {
		// A full cache must not interrupt live location updates.
	}
}

function geoError(code: number): string {
	const messages: Record<number, string> = {
		1: 'Permissão de localização negada.',
		2: 'Não foi possível obter sua localização.',
		3: 'Tempo esgotado ao buscar localização.'
	};
	return messages[code] ?? 'Erro ao buscar localização.';
}

async function waitForCapacitor(): Promise<boolean> {
	if (typeof window === 'undefined') return false;
	const { Capacitor } = await import('@capacitor/core');
	if (Capacitor.isNativePlatform()) return true;
	if (!('AndroidBridge' in window || 'webkit' in window)) return false;
	for (let i = 0; i < 10; i++) {
		await new Promise((r) => setTimeout(r, 300));
		if (Capacitor.isNativePlatform()) return true;
	}
	return false;
}

export async function getCurrentPosition(callbacks: GeoCallbacks): Promise<void> {
	const isNative = await waitForCapacitor();

	if (isNative) {
		try {
			const { Geolocation } = await import('@capacitor/geolocation');
			const pos = await Geolocation.getCurrentPosition({
				enableHighAccuracy: true,
				timeout: 10000
			});
			const fix = toFix(pos);
			savePosition(fix.coords);
			callbacks.onPosition(fix);
		} catch {
			callbacks.onError('Não foi possível obter sua localização.');
		}
		return;
	}

	navigator.geolocation.getCurrentPosition(
		(pos) => {
			const fix = toFix(pos);
			savePosition(fix.coords);
			callbacks.onPosition(fix);
		},
		(err) => callbacks.onError(geoError(err.code)),
		{ enableHighAccuracy: false, timeout: 10000 }
	);
}

export async function watchPosition(callbacks: GeoCallbacks): Promise<void> {
	const isNative = await waitForCapacitor();

	if (isNative) {
		try {
			const { Geolocation } = await import('@capacitor/geolocation');
			watchId = await Geolocation.watchPosition(NATIVE_WATCH_OPTIONS, (pos, err) => {
				if (err || !pos) return;
				const fix = toFix(pos);
				savePosition(fix.coords);
				callbacks.onPosition(fix);
			});
		} catch {
			callbacks.onError('Não foi possível rastrear sua localização.');
		}
		return;
	}

	watchId = watchBrowserPosition(callbacks);
}

function watchBrowserPosition(callbacks: GeoCallbacks): number {
	return navigator.geolocation.watchPosition(
		(pos) => {
			const fix = toFix(pos);
			savePosition(fix.coords);
			callbacks.onPosition(fix);
		},
		(err) => callbacks.onError(geoError(err.code)),
		{ enableHighAccuracy: true }
	);
}

export async function clearWatch(): Promise<void> {
	if (watchId === null) return;

	const isNative = await waitForCapacitor();
	if (isNative && typeof watchId === 'string') {
		const { Geolocation } = await import('@capacitor/geolocation');
		await Geolocation.clearWatch({ id: watchId });
	} else if (typeof watchId === 'number') {
		navigator.geolocation.clearWatch(watchId);
	}
	watchId = null;
}

async function requestNotificationPermission(): Promise<void> {
	try {
		const { LocalNotifications } = await import('@capacitor/local-notifications');
		const { display } = await LocalNotifications.checkPermissions();
		if (display !== 'granted') {
			await LocalNotifications.requestPermissions();
		}
	} catch {}
}

export async function startBackgroundWatch(callbacks: GeoCallbacks): Promise<void> {
	const generation = ++backgroundGeneration;
	const isNative = await waitForCapacitor();
	if (generation !== backgroundGeneration) return;
	if (!isNative) {
		backgroundWebWatchId = watchBrowserPosition(callbacks);
		return;
	}
	await requestNotificationPermission();
	if (generation !== backgroundGeneration) return;
	// The satellite and fused feeds can report the same observation with
	// slightly different times/coordinates. Keep one fix per burst.
	let latest = -Infinity;
	function receive(fix: GeoFix) {
		if (generation !== backgroundGeneration || fix.timestamp - latest < 250) return;
		latest = fix.timestamp;
		savePosition(fix.coords);
		callbacks.onPosition(fix);
	}

	// Start independently so a delayed background service cannot block the map.
	void startAssistWatch(generation, receive, callbacks.onError);
	try {
		const id = await backgroundPlugin().addWatcher(
			{
				backgroundMessage: 'Rota em andamento',
				backgroundTitle: 'TrackRide',
				requestPermissions: true,
				stale: false,
				distanceFilter: 0
			},
			(location?: Location, error?: CallbackError) => {
				if (generation !== backgroundGeneration) return;
				if (error) {
					callbacks.onError(error.message ?? 'Erro de GPS');
					return;
				}
				if (!location) return;
				const fix: GeoFix = {
					coords: [location.latitude, location.longitude],
					accuracyM: location.accuracy ?? null,
					speedMs: location.speed,
					bearingDeg: location.bearing,
					timestamp: location.time ?? Date.now()
				};
				receive(fix);
			}
		);
		if (generation !== backgroundGeneration) {
			await backgroundPlugin().removeWatcher({ id });
			return;
		}
		bgWatcherId = id;
	} catch {
		// The foreground watch continues even if the service is unavailable.
		if (generation === backgroundGeneration)
			callbacks.onError('GPS em segundo plano indisponível.');
	}
}

async function startAssistWatch(
	generation: number,
	receive: GeoCallbacks['onPosition'],
	onError: GeoCallbacks['onError']
) {
	try {
		const { Geolocation } = await import('@capacitor/geolocation');
		if (generation !== backgroundGeneration) return;
		const id = await Geolocation.watchPosition(
			{ ...NATIVE_WATCH_OPTIONS, interval: 500, minimumUpdateInterval: 400 },
			(pos, err) => {
				if (generation !== backgroundGeneration) return;
				if (pos && !err) receive(toFix(pos));
				else if (bgWatcherId === null) onError('Não foi possível rastrear sua localização.');
			}
		);
		if (generation !== backgroundGeneration) await Geolocation.clearWatch({ id });
		else backgroundAssistId = id;
	} catch {
		if (generation === backgroundGeneration && bgWatcherId === null)
			onError('Não foi possível rastrear sua localização.');
	}
}

export async function stopBackgroundWatch(): Promise<void> {
	++backgroundGeneration;
	const id = bgWatcherId;
	const assistId = backgroundAssistId;
	bgWatcherId = null;
	backgroundAssistId = null;
	if (backgroundWebWatchId !== null) {
		navigator.geolocation.clearWatch(backgroundWebWatchId);
		backgroundWebWatchId = null;
	}
	if (id !== null) {
		try {
			await backgroundPlugin().removeWatcher({ id });
		} catch {}
	}
	if (assistId !== null) {
		try {
			const { Geolocation } = await import('@capacitor/geolocation');
			await Geolocation.clearWatch({ id: assistId });
		} catch {}
	}
}
