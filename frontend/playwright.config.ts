import { defineConfig } from '@playwright/test';

const testWorker = process.env.TRACKRIDE_WORKER_TEST === '1' && !process.env.TRACKRIDE_E2E_URL;

export default defineConfig({
	testDir: './tests',
	timeout: 60000,
	expect: { timeout: 15000 },
	workers: 1,
	use: {
		serviceWorkers: 'block',
		permissions: ['geolocation'],
		geolocation: { latitude: -27.6, longitude: -48.53 },
		extraHTTPHeaders: testWorker ? { Host: 'trackride.invalid' } : undefined,
		baseURL: process.env.TRACKRIDE_E2E_URL ?? 'http://127.0.0.1:5174',
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true,
		screenshot: 'only-on-failure',
		trace: 'retain-on-failure',
		launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
			? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
			: {}
	},
	webServer: process.env.TRACKRIDE_E2E_URL
		? undefined
		: {
				command: testWorker
					? 'wrangler dev --config wrangler.jsonc --local --ip 127.0.0.1 --port 5174'
					: 'npm run dev -- --host 127.0.0.1 --port 5174',
				url: 'http://127.0.0.1:5174/login',
				timeout: 60000,
				env: {
					VITE_API_URL: 'http://127.0.0.1:3000',
					VITE_APP_BUILD: '1001',
					VITE_APP_VERSION_NAME: '0.3.1'
				}
			}
});
