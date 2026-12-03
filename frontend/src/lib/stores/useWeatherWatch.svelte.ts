import type { LatLng } from '#lib/services/routing.js';
import { findWeatherAhead, type WeatherAhead } from '#lib/services/weatherAhead.js';
import { toaster } from '#lib/stores/toaster.js';
import { vibrateHeavy } from '#lib/utils/haptics.js';

const CHECK_EVERY_M = 10_000;
const CHECK_EVERY_MS = 15 * 60_000;

export function useWeatherWatch() {
	let ahead = $state<WeatherAhead | null>(null);
	let dismissed = $state(false);
	let checking = false;
	let generation = 0;
	let outageReported = false;
	let lastCheckDistanceM = -Infinity;
	let lastCheckAt = 0;

	async function update(route: LatLng[], position: LatLng, distanceM: number, speedMs: number) {
		const now = Date.now();
		const due =
			distanceM - lastCheckDistanceM >= CHECK_EVERY_M || now - lastCheckAt >= CHECK_EVERY_MS;
		if (checking || !due || !navigator.onLine) return;
		checking = true;
		const startedIn = generation;
		lastCheckDistanceM = distanceM;
		lastCheckAt = now;
		try {
			const found = await findWeatherAhead(route, position, speedMs, now);
			if (startedIn !== generation) return;
			outageReported = false;
			const changed = found?.kind !== ahead?.kind || found?.severity !== ahead?.severity;
			if (found && changed) {
				dismissed = false;
				vibrateHeavy();
			}
			ahead = found;
		} catch {
			if (startedIn !== generation || outageReported) return;
			outageReported = true;
			toaster.warning({
				title: 'Clima à frente indisponível',
				description: 'Não foi possível consultar a previsão dos próximos quilômetros.'
			});
		} finally {
			if (startedIn === generation) checking = false;
		}
	}

	function reset() {
		generation++;
		checking = false;
		outageReported = false;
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
