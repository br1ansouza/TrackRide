<script lang="ts">
	import { Tween, prefersReducedMotion } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { RIDE_REPLAY_MS } from '#lib/utils/transitions.js';

	let { averageKmh, maxKmh }: { averageKmh: number; maxKmh: number } = $props();

	const RADIUS = 78;
	const CENTER = 100;
	const ARC_LENGTH = Math.PI * RADIUS;
	const SCALE_STEP_KMH = 20;
	const MIN_SCALE_KMH = 80;

	const scaleKmh = $derived(
		Math.max(MIN_SCALE_KMH, Math.ceil((maxKmh + 1) / SCALE_STEP_KMH) * SCALE_STEP_KMH)
	);
	const needle = new Tween(0, {
		duration: prefersReducedMotion.current ? 0 : RIDE_REPLAY_MS,
		easing: cubicOut
	});

	$effect(() => {
		needle.target = averageKmh;
	});

	function pointAt(kmh: number, radius: number): [number, number] {
		const angle = Math.PI * (1 - Math.min(kmh, scaleKmh) / scaleKmh);
		return [CENTER + radius * Math.cos(angle), CENTER - radius * Math.sin(angle)];
	}

	const maxTick = $derived([pointAt(maxKmh, RADIUS - 11), pointAt(maxKmh, RADIUS + 11)]);
</script>

<div class="relative mx-auto w-full max-w-[17rem]">
	<svg viewBox="0 0 200 112" class="w-full" aria-hidden="true">
		<path
			class="track"
			d="M {CENTER - RADIUS} {CENTER} A {RADIUS} {RADIUS} 0 0 1 {CENTER + RADIUS} {CENTER}"
		/>
		<path
			class="fill"
			d="M {CENTER - RADIUS} {CENTER} A {RADIUS} {RADIUS} 0 0 1 {CENTER + RADIUS} {CENTER}"
			stroke-dasharray="{ARC_LENGTH} {ARC_LENGTH}"
			stroke-dashoffset={ARC_LENGTH * (1 - Math.min(needle.current, scaleKmh) / scaleKmh)}
		/>
		<line class="max" x1={maxTick[0][0]} y1={maxTick[0][1]} x2={maxTick[1][0]} y2={maxTick[1][1]} />
	</svg>
	<div class="absolute inset-x-0 bottom-0 flex flex-col items-center">
		<span class="text-4xl font-bold leading-none text-white tabular-nums">
			{Math.round(needle.current)}
		</span>
		<span class="text-xs text-surface-300">km/h de média em movimento</span>
	</div>
</div>
<p class="mt-2 flex items-center justify-center gap-1.5 text-xs text-surface-300">
	<span class="max-key"></span>
	máxima de <strong class="font-semibold text-white">{maxKmh} km/h</strong>
</p>

<style>
	.track,
	.fill {
		fill: none;
		stroke-width: 12;
		stroke-linecap: round;
	}
	.track {
		stroke: var(--color-surface-700);
	}
	.fill {
		stroke: var(--color-primary-300);
	}
	.max {
		stroke: var(--color-warning-300);
		stroke-width: 3;
		stroke-linecap: round;
	}
	.max-key {
		width: 3px;
		height: 12px;
		border-radius: 2px;
		background: var(--color-warning-300);
	}
</style>
