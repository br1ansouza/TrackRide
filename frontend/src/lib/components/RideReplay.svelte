<script lang="ts">
	import { Motorbike } from 'lucide-svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { buildRideSketch } from '#lib/utils/rideSketch.js';
	import { RIDE_REPLAY_MS } from '#lib/utils/transitions.js';

	let { pathCoords }: { pathCoords: number[] } = $props();

	const WIDTH = 340;
	const HEIGHT = 190;
	const PADDING = 26;
	const RIDER_SIZE = 22;

	const sketch = $derived(buildRideSketch(pathCoords, WIDTH, HEIGHT, PADDING));
	const still = $derived(prefersReducedMotion.current);
</script>

{#if sketch}
	<svg
		class="replay"
		class:still
		viewBox="0 0 {WIDTH} {HEIGHT}"
		style="--replay-ms: {RIDE_REPLAY_MS}ms;"
		aria-hidden="true"
	>
		<path class="road" d={sketch.path} />
		<path class="glow" d={sketch.path} pathLength="1" />
		<path class="trace" d={sketch.path} pathLength="1" />
		<circle class="origin" cx={sketch.start[0]} cy={sketch.start[1]} r="5" />
		<circle class="arrival" cx={sketch.end[0]} cy={sketch.end[1]} r="6" />
		<g class="rider" transform={still ? `translate(${sketch.end[0]} ${sketch.end[1]})` : undefined}>
			{#if !still}
				<animateMotion dur="{RIDE_REPLAY_MS}ms" begin="0.35s" fill="freeze" path={sketch.path} />
			{/if}
			<circle r="15" />
			<Motorbike size={RIDER_SIZE} x={-RIDER_SIZE / 2} y={-RIDER_SIZE / 2} />
		</g>
	</svg>
{/if}

<style>
	.replay {
		width: 100%;
		overflow: visible;
	}
	.road {
		fill: none;
		stroke: var(--color-surface-700);
		stroke-width: 7;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.trace,
	.glow {
		fill: none;
		stroke: var(--color-primary-300);
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		animation: draw var(--replay-ms) linear 0.35s forwards;
	}
	.trace {
		stroke-width: 3.5;
	}
	.glow {
		stroke-width: 12;
		opacity: 0.22;
		filter: blur(5px);
	}
	.origin {
		fill: var(--color-success-500);
		stroke: var(--color-surface-950);
		stroke-width: 2;
	}
	.arrival {
		fill: var(--color-primary-500);
		stroke: var(--color-surface-50);
		stroke-width: 2;
		transform-box: fill-box;
		transform-origin: center;
		transform: scale(0);
		animation: arrive 0.45s cubic-bezier(0.3, 1.6, 0.5, 1) calc(var(--replay-ms) + 0.35s) forwards;
	}
	.rider circle {
		fill: var(--color-surface-950);
		stroke: var(--color-primary-300);
		stroke-width: 2;
	}
	.rider {
		color: var(--color-surface-50);
	}
	.still .trace,
	.still .glow {
		stroke-dashoffset: 0;
		animation: none;
	}
	.still .arrival {
		transform: none;
		animation: none;
	}
	@keyframes draw {
		to {
			stroke-dashoffset: 0;
		}
	}
	@keyframes arrive {
		to {
			transform: scale(1);
		}
	}
</style>
