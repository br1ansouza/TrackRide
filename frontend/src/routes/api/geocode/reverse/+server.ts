import { parseLatLon } from '#lib/server/coords.js';
import { reverseUrl, pickDistrict } from '#lib/services/external/photon.js';
import { EXTERNAL_USER_AGENT } from '#lib/services/external/userAgent.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const coords = parseLatLon(url);
	if (!coords)
		return new Response(JSON.stringify({ error: 'lat and lon required' }), { status: 400 });

	try {
		const response = await fetch(reverseUrl(coords.lat, coords.lon), {
			signal: AbortSignal.timeout(8000),
			headers: { 'User-Agent': EXTERNAL_USER_AGENT }
		});
		if (!response.ok) {
			return new Response(JSON.stringify({ district: null }), {
				status: 502,
				headers: { 'Content-Type': 'application/json' }
			});
		}
		const data = await response.json();

		return new Response(
			JSON.stringify({
				district: pickDistrict(data),
				city: data.features?.[0]?.properties?.city ?? null
			}),
			{
				headers: { 'Content-Type': 'application/json' }
			}
		);
	} catch (error) {
		console.error('Reverse geocoding failed:', error);
		return new Response(JSON.stringify({ district: null }), {
			status: 502,
			headers: { 'Content-Type': 'application/json' }
		});
	}
};
