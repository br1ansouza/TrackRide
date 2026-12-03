import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export async function vibrate(): Promise<void> {
	try {
		await Haptics.impact({ style: ImpactStyle.Light });
	} catch {
		navigator.vibrate?.(15);
	}
}

export async function vibrateHeavy(): Promise<void> {
	try {
		await Haptics.impact({ style: ImpactStyle.Heavy });
	} catch {
		navigator.vibrate?.(30);
	}
}

const ARRIVAL_PATTERN_MS = [30, 70, 30, 70, 90];

export async function vibrateArrival(): Promise<void> {
	try {
		await Haptics.notification({ type: NotificationType.Success });
	} catch {
		navigator.vibrate?.(ARRIVAL_PATTERN_MS);
	}
}
