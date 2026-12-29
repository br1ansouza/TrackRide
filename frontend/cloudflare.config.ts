// SvelteKit adapter 10 uses this file for builds. Wrangler still handles local testing and deploys.
export default {
	worker: {
		name: 'trackride',
		compatibilityDate: '2026-08-14',
		compatibilityFlags: ['nodejs_als'],
		env: { ASSETS: { type: 'assets' } },
		observability: { enabled: true }
	}
};
