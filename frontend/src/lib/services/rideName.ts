import { isStandaloneBuild } from '#lib/utils/platform.js';
import { formatClock } from '#lib/utils/routeFormat.js';
import { reverseUrl, type PhotonResponse } from './external/photon';
import type { LatLng } from './routing';

async function place([lat, lon]: LatLng): Promise<{ city?: string; district?: string }> {
	if (!navigator.onLine) return {};
	try {
		const y = Number(lat.toFixed(3));
		const x = Number(lon.toFixed(3));
		const url = isStandaloneBuild ? reverseUrl(y, x) : `/api/geocode/reverse?lat=${y}&lon=${x}`;
		const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
		if (!response.ok) return {};
		if (!isStandaloneBuild) return await response.json();
		const data: PhotonResponse = await response.json();
		const props = data.features?.[0]?.properties;
		return { city: props?.city, district: props?.district || props?.locality };
	} catch {}
	return {};
}

export async function rideName(path: LatLng[], started: number) {
	const date = new Date(started).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
	const [from, to] = await Promise.all([place(path[0]), place(path[path.length - 1])]);
	const city = from.city;
	const local = city && city === to.city;
	const name = local
		? `Passeio em ${city}`
		: city && to.city
			? `${city} → ${to.city}`
			: `Passeio de ${date} às ${formatClock(started)}`;
	return {
		name,
		origin_name: (local && from.district) || city || 'Início',
		destination_name: (local && to.district) || to.city || 'Chegada'
	};
}
