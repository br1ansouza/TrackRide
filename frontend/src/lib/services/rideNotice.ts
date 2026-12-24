import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Haptics } from '@capacitor/haptics';

const id = 25030;
const channelId = 'pilotagem-parada';
const actionTypeId = 'pilotagem';
let latest: string | null = null;

export function listenForRideActions(handle: (finish: boolean) => void) {
	if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('LocalNotifications'))
		return () => {};
	const listener = LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
		if (!latest || event.notification.id !== id || event.notification.extra?.key !== latest) return;
		if (event.actionId === 'finish' || event.actionId === 'continue')
			handle(event.actionId === 'finish');
	});
	return () => {
		void listener.then((l) => l.remove()).catch(() => {});
	};
}

export async function rideNotice(key: string | null) {
	latest = key;
	if (!Capacitor.isNativePlatform()) {
		if (key) navigator.vibrate?.([500, 200, 500, 200, 500]);
		return;
	}
	if (!key) {
		await LocalNotifications.removeDeliveredNotifications({
			notifications: [{ id, title: '', body: '' }]
		});
		return;
	}
	await LocalNotifications.createChannel({
		id: channelId,
		name: 'Pilotagem parada',
		importance: 4,
		vibration: true,
		visibility: 0
	});
	await LocalNotifications.registerActionTypes({
		types: [
			{
				id: actionTypeId,
				actions: [
					{ id: 'continue', title: 'Continuar gravando' },
					{ id: 'finish', title: 'Encerrar agora' }
				]
			}
		]
	});
	if (key !== latest) return;
	await LocalNotifications.schedule({
		notifications: [
			{
				id,
				channelId,
				actionTypeId,
				extra: { key },
				title: 'Você está parado há 25 minutos',
				body: 'A gravação termina em 5 minutos. Quer continuar gravando?',
				autoCancel: true
			}
		]
	});
	if (key === latest && document.visibilityState === 'visible')
		await Haptics.vibrate({ duration: 700 });
}
