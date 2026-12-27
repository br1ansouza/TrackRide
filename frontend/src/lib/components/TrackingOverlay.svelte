<script lang="ts">
	import LaneGuidance from './LaneGuidance.svelte';
	import type { LaneAdvice } from '../utils/guidance';
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { keepRideVisible } from '../services/rideScreen';
	import type { Snippet } from 'svelte';
	import { Square, Route, Clock, Gauge } from 'lucide-svelte';
	import { safeTop, safeBottom } from '#lib/utils/safeArea.js';

	onMount(keepRideVisible);

	interface Props {
		waiting: boolean;
		guide: LaneAdvice | null;
		distanceKm: number;
		elapsed: string;
		speedKmh: number;
		free?: boolean;
		onStop: () => void;
		children?: Snippet;
	}

	let {
		waiting,
		guide,
		distanceKm,
		elapsed,
		speedKmh,
		free = false,
		onStop,
		children
	}: Props = $props();

	function revealGuide(node: HTMLElement) {
		const height = node.scrollHeight;
		return {
			duration: prefersReducedMotion.current ? 0 : 320,
			easing: cubicOut,
			css: (t: number) =>
				`height: ${height * t}px; opacity: ${t}; transform: translateY(${(t - 1) * 8}px)`
		};
	}
	const SPEED_TAU = 0.25;

	let displaySpeed = $state(0);

	$effect(() => {
		const target = speedKmh;
		let previous = performance.now();
		let frame = requestAnimationFrame(function step(now) {
			const dt = (now - previous) / 1000;
			previous = now;
			displaySpeed += (target - displaySpeed) * (1 - Math.exp(-dt / SPEED_TAU));
			if (Math.abs(target - displaySpeed) > 0.05) frame = requestAnimationFrame(step);
			else displaySpeed = target;
		});
		return () => cancelAnimationFrame(frame);
	});
</script>

<div
	class="pointer-events-none absolute inset-x-0 z-[700] flex justify-center px-4 landscape:justify-start"
	style="top: {safeTop}; padding-left: calc(1rem + env(safe-area-inset-left));"
>
	<div
		class:expanded={guide && !waiting}
		class="instruments flex flex-col items-center rounded-2xl bg-surface-900/95 px-5 py-3 shadow-lg backdrop-blur-sm"
	>
		{#if guide && !waiting}
			<div class="lane-reveal" transition:revealGuide><LaneGuidance {guide} /></div>
		{/if}
		<div class="flex items-center gap-3">
			<div class="flex flex-col items-center">
				<span class="text-lg font-bold text-ink">{distanceKm}</span>
				<span class="flex items-center gap-1 text-[10px] text-surface-400">
					<Route size={10} /> km
				</span>
			</div>
			<div class="h-8 w-px bg-surface-700"></div>
			<div class="flex flex-col items-center">
				<span class="text-lg font-bold text-ink">{elapsed}</span>
				<span class="flex items-center gap-1 text-[10px] text-surface-400">
					<Clock size={10} /> tempo
				</span>
			</div>
			<div class="h-8 w-px bg-surface-700"></div>
			<div class="flex flex-col items-center">
				<span class="text-lg font-bold text-ink tabular-nums">{Math.round(displaySpeed)}</span>
				<span class="flex items-center gap-1 text-[10px] text-surface-400">
					<Gauge size={10} /> km/h
				</span>
			</div>
		</div>
		{@render children?.()}
	</div>
</div>

<div
	class="actions pointer-events-none absolute inset-x-0 z-[700] flex justify-center"
	style="bottom: {safeBottom};"
>
	{#if waiting}
		<div
			role="status"
			class="waiting max-w-[calc(100vw-116px)] text-center rounded-full bg-surface-900/95 px-4 py-2 text-xs font-semibold text-ink shadow"
		>
			O tempo começa quando você se mover
		</div>
	{/if}
	<button
		type="button"
		onclick={onStop}
		class="pointer-events-auto flex items-center gap-2 rounded-full px-6 py-3 shadow-lg transition-colors"
		style="background-color: var(--color-ride-danger-500);"
	>
		<Square size={18} class="text-white" fill="white" />
		<span class="text-sm font-semibold text-white">
			{free ? 'Encerrar pilotagem' : 'Encerrar rota'}
		</span>
	</button>
</div>

<style>
	.lane-reveal {
		width: 100%;
		overflow: hidden;
		contain: inline-size;
	}
	.instruments {
		min-width: min(204px, 100%);
	}
	@media (prefers-reduced-motion: no-preference) {
		.instruments {
			transition:
				min-width 320ms cubic-bezier(0.22, 1, 0.36, 1),
				padding-inline 320ms ease;
		}
	}
	.expanded {
		min-width: min(278px, 100%);
		padding-inline: 16px;
	}
	.actions {
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}
	@media (orientation: landscape) {
		.actions {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		}
		.actions button {
			grid-column: 2;
			grid-row: 1;
			align-self: end;
		}
		.waiting {
			grid-column: 1;
			grid-row: 1;
			justify-self: end;
			margin-left: calc(40px + env(safe-area-inset-left));
			text-wrap: balance;
			min-height: 44px;
			display: flex;
			align-items: center;
			justify-content: center;
			font-size: 13px;
			padding-inline: 12px;
			line-height: 1.2;
		}
	}
	@media (orientation: landscape) and (max-width: 650px) {
		.expanded {
			min-width: 238px;
			padding-inline: 12px;
		}
		.waiting {
			padding-inline: 10px;
			font-size: 12px;
		}
	}
</style>
