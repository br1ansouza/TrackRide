import { registerPlugin } from '@capacitor/core';
import { parseRelease, type AppRelease } from '#lib/config/appUpdate.js';
import { installedBuild, isStandaloneBuild, proxyBaseUrl } from '#lib/utils/platform.js';

export type UpdateCheck =
	{ status: 'available'; release: AppRelease } | { status: 'current' } | { status: 'unavailable' };

export async function checkForUpdate(): Promise<UpdateCheck> {
	if (installedBuild === null) return { status: 'unavailable' };
	const baseUrl = isStandaloneBuild ? proxyBaseUrl : '';
	if (isStandaloneBuild && !baseUrl) return { status: 'unavailable' };
	try {
		const response = await fetch(`${baseUrl}/api/app-update`, {
			cache: 'no-store',
			signal: AbortSignal.timeout(10000)
		});
		if (!response.ok) return { status: 'unavailable' };
		const release = parseRelease(await response.json());
		if (!release) return { status: 'unavailable' };
		return release.versionCode > installedBuild
			? { status: 'available', release }
			: { status: 'current' };
	} catch {
		return { status: 'unavailable' };
	}
}

export const updater = registerPlugin<{
	install(options: { versionCode: number; sha256: string }): Promise<void>;
}>('AppUpdate');
