import type { RouteScore } from '#lib/services/routeScore.js';

export const SCORE_TONES: Record<RouteScore['color'], { value: string; label: string }> = {
	safe: { value: 'var(--color-ride-safe-300)', label: 'var(--color-ride-safe-100)' },
	alert: { value: 'var(--color-ride-alert-300)', label: 'var(--color-ride-alert-100)' },
	danger: { value: 'var(--color-ride-danger-300)', label: 'var(--color-ride-danger-100)' }
};
