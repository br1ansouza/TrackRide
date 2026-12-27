import { test, expect } from '@playwright/test';

test.skip(process.env.TRACKRIDE_LIVE_OSRM !== '1', 'Requires live OSRM routing');

for (const { city, destination, highway } of [
	{ city: 'Teutônia', destination: [-29.4816568, -51.813752], highway: 'BR-453' },
	{ city: 'Curitiba', destination: [-25.4296, -49.2713], highway: 'BR-280' }
]) {
	test(`Carvoeira to ${city} offers a second highway`, async ({ page }) => {
		await page.goto('/login');
		const responses: Promise<string>[] = [];
		page.on('response', (response) => {
			if (response.url().includes('/api/route?')) responses.push(response.text());
		});
		const result = await page.evaluate(async (end) => {
			const { fetchRoutes } = await import('/src/lib/services/routing.ts');
			const plan = await fetchRoutes([-27.6035661, -48.5280992], end);
			return ((await plan.additional) ?? plan.options).map((route) => [
				route.totalDistance,
				route.totalDuration
			]);
		}, destination);
		console.log(city, result);
		expect(result.length).toBeGreaterThanOrEqual(2);
		expect(await responses.at(-1)).toContain(highway);
	});
}
