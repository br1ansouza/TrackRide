const AUTO_OFFLINE_MAPS_KEY = 'trackride:auto-offline-maps';

const RIDE_ALERTS_KEY = 'trackride:ride-alerts';
let rideAlerts = $state(
	typeof localStorage === 'undefined' || localStorage.getItem(RIDE_ALERTS_KEY) !== '0'
);

let autoOfflineMaps = $state(
	typeof localStorage !== 'undefined' && localStorage.getItem(AUTO_OFFLINE_MAPS_KEY) === '1'
);

export function useSettings() {
	return {
		get rideAlerts() {
			return rideAlerts;
		},
		setRideAlerts(value: boolean) {
			rideAlerts = value;
			localStorage.setItem(RIDE_ALERTS_KEY, value ? '1' : '0');
		},
		get autoOfflineMaps() {
			return autoOfflineMaps;
		},
		setAutoOfflineMaps(value: boolean) {
			autoOfflineMaps = value;
			localStorage.setItem(AUTO_OFFLINE_MAPS_KEY, value ? '1' : '0');
		}
	};
}
