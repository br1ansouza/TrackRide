import type { LatLng } from '#lib/services/routing.js';
import { findWeatherAhead, type WeatherAhead } from '#lib/services/weatherAhead.js';
import { vibrateHeavy } from '#lib/utils/haptics.js';

const CHECK_EVERY_M = 10_000;
const CHECK_EVERY_MS = 15 * 60_000;

export function useWeatherWatch() {
	let ahead = $state<WeatherAhead | null>(null);
	let dismissed = $state(false);
	let checking = false;
	let lastCheckDistanceM = -Infinity;
	let lastCheckAt = 0;

	async function update(route: LatLng[], position: LatLng, distanceM: number, speedMs: number) {
		const now = Date.now();
		const due =
			distanceM - lastCheckDistanceM >= CHECK_EVERY_M || now - lastCheckAt >= CHECK_EVERY_MS;
		if (checking || !due || !navigator.onLine) return;
		checking = true;
		lastCheckDistanceM = distanceM;
		lastCheckAt = now;
		try {
			const found = await findWeatherAhead(route, position, speedMs, now);
			const changed = found?.kind !== ahead?.kind || found?.severity !== ahead?.severity;
			if (found && changed) {
				dismissed = false;
				vibrateHeavy();
			}
			ahead = found;
		} catch (error) {
			console.error('Falha ao verificar o clima à frente:', error);
		} finally {
			checking = false;
		}
	}

	function reset() {
		ahead = null;
		dismissed = false;
		lastCheckDistanceM = -Infinity;
		lastCheckAt = 0;
	}

	return {
		get ahead() {
			return dismissed ? null : ahead;
		},
		update,
		reset,
		dismiss() {
			dismissed = true;
		}
	};
}
