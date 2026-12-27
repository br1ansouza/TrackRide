<script lang="ts">
	import { onMount } from 'svelte';
	import { keepRideVisible } from '../services/rideScreen';
	import type { Snippet } from 'svelte';
	import { Square, Route, Clock, Gauge } from 'lucide-svelte';
	import { safeTop, safeBottom } from '#lib/utils/safeArea.js';

	onMount(keepRideVisible);

	interface Props {
		waiting: boolean;
		remaining: number | null;
		guide: { valid: boolean[]; distance: number } | null;
		distanceKm: number;
		elapsed: string;
		speedKmh: number;
		free?: boolean;
		onStop: () => void;
		children?: Snippet;
	}

	let {
		waiting,
		remaining,
		guide,
		distanceKm,
		elapsed,
		speedKmh,
		free = false,
		onStop,
		children
	}: Props = $props();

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
		class="flex flex-col items-center rounded-2xl bg-surface-900/90 px-5 py-3 shadow-lg backdrop-blur-sm"
	>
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
		{#if remaining !== null}
			<div class="mt-1 text-xs font-semibold text-ink">
				Faltam {remaining < 1000
					? Math.round(remaining) + ' m'
					: (remaining / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' km'}
			</div>
		{/if}
		{@render children?.()}
	</div>
</div>

<div
	class="pointer-events-none absolute inset-x-0 z-[700] flex justify-center"
	style="bottom: {safeBottom}; flex-direction:column; align-items:center; gap:10px;"
>
	{#if waiting}
		<div
			role="status"
			class="max-w-[calc(100vw-116px)] text-center rounded-full bg-surface-900/95 px-4 py-2 text-xs font-semibold text-ink shadow"
		>
			O tempo começa quando você se mover
		</div>
	{:else if guide}
		<div class="lanes" role="status">
			<div class="flex min-w-0 gap-1" aria-hidden="true">
				{#each guide.valid as valid}<span class:valid>{valid ? '✓' : '·'}</span>{/each}
			</div>
			<div>
				<strong>
					{guide.valid.filter(Boolean).length > 1
						? 'Use as destacadas'
						: guide.valid[0]
							? 'Fique à esquerda'
							: guide.valid.at(-1)
								? 'Fique à direita'
								: 'Use a destacada'}
				</strong>
				<div class="text-xs">em {Math.max(5, Math.round(guide.distance / 5) * 5)} m</div>
			</div>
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
	.lanes {
		max-width: calc(100vw - 116px);
		display: flex;
		align-items: center;
		gap: 12px;
		background: #111820;
		color: white;
		padding: 9px 14px;
		border-radius: 16px;
		font-size: 14px;
		box-shadow: 0 3px 12px #0003;
	}
	.lanes span {
		width: 24px;
		min-width: 10px;
		overflow: hidden;
		text-align: center;
		background: #384353;
		color: #d2d9e4;
		border-radius: 5px;
		font: bold 24px/32px sans-serif;
	}
	.lanes .valid {
		background: #80f0c2;
		color: #0c2520;
	}
</style>
