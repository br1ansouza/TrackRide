import { Capacitor, registerPlugin } from '@capacitor/core';

const screen = registerPlugin<{ keepAwake(options: { enabled: boolean }): Promise<void> }>(
	'RideScreen'
);

export function keepRideVisible() {
	if (Capacitor.getPlatform() === 'android') {
		const set = (enabled: boolean) => void screen.keepAwake({ enabled }).catch(console.warn);
		set(true);
		return () => set(false);
	}
	let active = true;
	let lock: WakeLockSentinel | undefined;
	async function acquire() {
		if (document.hidden || !navigator.wakeLock || (lock && !lock.released)) return;
		try {
			const next = await navigator.wakeLock.request('screen');
			if (!active) await next.release();
			else lock = next;
		} catch {
			/* Some browsers deny the request in power saving mode. */
		}
	}
	void acquire();
	document.addEventListener('visibilitychange', acquire);
	return () => {
		active = false;
		document.removeEventListener('visibilitychange', acquire);
		void lock?.release();
	};
}
