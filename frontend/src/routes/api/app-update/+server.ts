import { VERSION_MANIFEST_URL, parseRelease, type AppRelease } from '#lib/config/appUpdate.js';
import { EXTERNAL_USER_AGENT } from '#lib/services/external/userAgent.js';
import { TtlCache } from '#lib/utils/ttlCache.js';
import type { RequestHandler } from './$types';

const CACHE_KEY = 'latest';
const cache = new TtlCache<AppRelease>(5 * 60 * 1000, 1);

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
	});
}

export const GET: RequestHandler = async () => {
	const cached = cache.get(CACHE_KEY);
	if (cached) return json(cached);

	try {
		const response = await fetch(VERSION_MANIFEST_URL, {
			signal: AbortSignal.timeout(8000),
			headers: { 'User-Agent': EXTERNAL_USER_AGENT }
		});
		if (!response.ok) return json({ error: 'manifest unavailable' }, 502);
		const release = parseRelease(await response.json());
		if (!release) return json({ error: 'manifest invalid' }, 502);
		cache.set(CACHE_KEY, release);
		return json(release);
	} catch (error) {
		console.error('App update check failed:', error);
		return json({ error: 'manifest unavailable' }, 502);
	}
};
