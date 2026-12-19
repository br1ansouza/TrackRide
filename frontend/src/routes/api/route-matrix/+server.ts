import { fetchWithRetry } from '#lib/utils/fetchRetry.js';
import { tableUrl } from '#lib/services/external/osrm.js';
import { EXTERNAL_USER_AGENT } from '#lib/services/external/userAgent.js';
import { validLonLatList } from '#lib/server/coords.js';
import type { RequestHandler } from './$types';

const MAX_COORDINATES = 14;

export const GET: RequestHandler = async ({ url }) => {
	const coords = url.searchParams.get('coords');
	if (!validLonLatList(coords, MAX_COORDINATES)) {
		return new Response(JSON.stringify({}), {
			status: 400,
			headers: { 'Content-Type': 'application/json' }
		});
	}

	const response = await fetchWithRetry(
		tableUrl(coords),
		{ headers: { 'User-Agent': EXTERNAL_USER_AGENT } },
		{ retries: 1, delayMs: 500, label: 'OSRM Table' }
	);
	if (!response) {
		return new Response(
			JSON.stringify({ code: 'Error', message: 'Matriz de rotas indisponível' }),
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
