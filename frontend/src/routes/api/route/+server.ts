import { fetchWithRetry } from '#lib/utils/fetchRetry.js';
import { routeUrl } from '#lib/services/external/osrm.js';
import { EXTERNAL_USER_AGENT } from '#lib/services/external/userAgent.js';
import { validLonLatList } from '#lib/server/coords.js';
import type { RequestHandler } from './$types';

const MAX_WAYPOINTS = 50;

export const GET: RequestHandler = async ({ url }) => {
	const coords = url.searchParams.get('coords');
	const origin = url.searchParams.get('origin');
	const destination = url.searchParams.get('destination');

	const waypoints = coords || (origin && destination ? `${origin};${destination}` : null);
	if (!validLonLatList(waypoints, MAX_WAYPOINTS)) {
		return new Response(JSON.stringify({}), {
			status: 400,
			headers: { 'Content-Type': 'application/json' }
		});
	}

	const rawBearings = url.searchParams.get('bearings');
	const bearings = rawBearings && /^[\d,;]+$/.test(rawBearings) ? rawBearings : undefined;

	const alternatives = url.searchParams.get('alternatives') === '1';

	const response = await fetchWithRetry(
		routeUrl(waypoints, bearings, alternatives),
		{ headers: { 'User-Agent': EXTERNAL_USER_AGENT } },
		{ delayMs: 500, label: 'OSRM' }
	);
	if (!response) {
		return new Response(
			JSON.stringify({ code: 'Error', message: 'Serviço de roteamento indisponível' }),
			{
				status: 502,
				headers: { 'Content-Type': 'application/json' }
			}
		);
	}

	return new Response(await response.text(), {
		headers: { 'Content-Type': 'application/json' }
	});
};
