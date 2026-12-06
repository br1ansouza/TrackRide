const RELEASE_URL = 'https://github.com/br1ansouza/TrackRide/releases/download/apk-latest';

export const APK_DOWNLOAD_URL = `${RELEASE_URL}/TrackRide.apk`;
export const VERSION_MANIFEST_URL = `${RELEASE_URL}/version.json`;

export interface AppRelease {
	versionCode: number;
	versionName: string;
	publishedAt: string | null;
}

export function parseRelease(data: unknown): AppRelease | null {
	if (!data || typeof data !== 'object') return null;
	const { versionCode, versionName, publishedAt } = data as Record<string, unknown>;
	if (!Number.isInteger(versionCode) || (versionCode as number) <= 0) return null;
	if (typeof versionName !== 'string' || !/^[\w.-]{1,32}$/.test(versionName)) return null;
	return {
		versionCode: versionCode as number,
		versionName,
		publishedAt: typeof publishedAt === 'string' ? publishedAt : null
	};
}
