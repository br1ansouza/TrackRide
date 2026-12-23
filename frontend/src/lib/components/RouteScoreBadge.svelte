<script lang="ts">
	import { Tooltip } from '@skeletonlabs/skeleton-svelte';
	import type { RouteAlert } from '#lib/services/alerts.js';
	import type { RouteScore } from '#lib/services/routeScore.js';
	import { ALERT_ICONS, alertColor } from '#lib/utils/alertIcons.js';
	import { SCORE_TONES } from '#lib/utils/scoreTones.js';

	interface Props {
		score: RouteScore;
		alerts: RouteAlert[];
	}

	let { score, alerts }: Props = $props();

	const RADIUS = 28;
	const CIRCUMFERENCE = Math.PI * RADIUS;
	let offset = $derived(CIRCUMFERENCE - (score.value / 100) * CIRCUMFERENCE);
	const COLOR_MAP: Record<RouteScore['color'], string> = {
		safe: 'var(--color-success-500)',
		alert: 'var(--color-warning-500)',
		danger: 'var(--color-error-500)'
	};
	let strokeColor = $derived(COLOR_MAP[score.color]);
	let tone = $derived(SCORE_TONES[score.color]);
</script>

<div class="flex min-w-0 flex-1 items-center gap-2 py-1 @min-[320px]:gap-3">
	<div class="relative size-14 shrink-0 @min-[320px]:size-16">
		<svg viewBox="0 0 64 64" class="h-full w-full -rotate-90">
			<circle
				cx="32"
				cy="32"
				r={RADIUS}
				fill="none"
				stroke-width="5"
				stroke-dasharray="{CIRCUMFERENCE} {CIRCUMFERENCE}"
				stroke-dashoffset={CIRCUMFERENCE / 2}
				stroke-linecap="round"
				style:stroke="var(--color-surface-700)"
			/>
			<circle
				cx="32"
				cy="32"
				r={RADIUS}
				fill="none"
				stroke-width="5"
				stroke-dasharray="{CIRCUMFERENCE} {CIRCUMFERENCE}"
				stroke-dashoffset={offset + CIRCUMFERENCE / 2}
				stroke-linecap="round"
				class="transition-all duration-500"
				style:stroke={strokeColor}
			/>
		</svg>
		<span
			class="absolute inset-0 flex items-center justify-center pt-1 text-lg font-bold"
			style="color: {tone.value};"
		>
			{score.value}
		</span>
	</div>
	<div class="flex flex-col gap-1">
		<span
			class="text-sm font-semibold leading-tight @min-[320px]:text-base"
			style="color: {tone.label};"
		>
			{score.label}
		</span>
		{#if alerts.length > 0}
			<div class="flex flex-wrap gap-2">
				{#each alerts as alert}
					{@const Icon = ALERT_ICONS[alert.type]}
					<Tooltip
						positioning={{ placement: 'top', strategy: 'fixed' }}
						openDelay={200}
						closeDelay={0}
					>
						<Tooltip.Trigger>
							<Icon size={16} color={alertColor(alert.severity)} />
						</Tooltip.Trigger>
						<Tooltip.Positioner class="z-[1100]" style="z-index: 1100;">
							<Tooltip.Content class="rounded bg-surface-900 px-2 py-1 text-xs text-ink shadow-lg">
								{alert.message}
							</Tooltip.Content>
						</Tooltip.Positioner>
					</Tooltip>
				{/each}
			</div>
		{/if}
	</div>
</div>
