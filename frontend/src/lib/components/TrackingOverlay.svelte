<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Square, Route, Clock, Gauge } from 'lucide-svelte';
	import { safeTop, safeBottom } from '#lib/utils/safeArea.js';

	interface Props {
		distanceKm: number;
		elapsed: string;
		speedKmh: number;
		free?: boolean;
		onStop: () => void;
		children?: Snippet;
	}

	let { distanceKm, elapsed, speedKmh, free = false, onStop, children }: Props = $props();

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
		<div class="flex items-center gap-4">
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
	class="pointer-events-none absolute inset-x-0 z-[700] flex justify-center"
	style="bottom: {safeBottom};"
>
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
