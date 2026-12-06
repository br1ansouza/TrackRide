export type ThemePreference = 'dark' | 'light' | 'system';
export type ThemeMode = 'dark' | 'light';

const THEME_KEY = 'trackride:theme';
const PREFERENCES: ThemePreference[] = ['dark', 'light', 'system'];
const browser = typeof window !== 'undefined';
const systemLightQuery = browser ? window.matchMedia('(prefers-color-scheme: light)') : null;

function storedPreference(): ThemePreference {
	if (!browser) return 'dark';
	try {
		const stored = localStorage.getItem(THEME_KEY) as ThemePreference | null;
		return stored && PREFERENCES.includes(stored) ? stored : 'dark';
	} catch {
		return 'dark';
	}
}

let preference = $state<ThemePreference>(storedPreference());
let systemLight = $state(systemLightQuery?.matches ?? false);

function resolveMode(): ThemeMode {
	if (preference === 'system') return systemLight ? 'light' : 'dark';
	return preference;
}

function applyMode() {
	if (browser) document.documentElement.dataset.mode = resolveMode();
}

systemLightQuery?.addEventListener('change', (event) => {
	systemLight = event.matches;
	applyMode();
});
applyMode();

export function useTheme() {
	return {
		get preference() {
			return preference;
		},
		get mode() {
			return resolveMode();
		},
		setPreference(value: ThemePreference) {
			preference = value;
			try {
				localStorage.setItem(THEME_KEY, value);
			} catch {}
			applyMode();
		}
	};
}
