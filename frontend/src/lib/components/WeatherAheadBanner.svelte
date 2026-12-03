<script lang="ts">
	import { CloudRain, Wind, Fuel, X } from 'lucide-svelte';
	import { fly } from 'svelte/transition';
	import { transitions } from '#lib/utils/transitions.js';
	import type { WeatherAhead } from '#lib/services/weatherAhead.js';

	interface Props {
		ahead: WeatherAhead;
		onDismiss: () => void;
	}

	let { ahead, onDismiss }: Props = $props();

	const title = $derived(
		ahead.kind === 'wind'
			? 'Vento muito forte'
			: ahead.severity === 'danger'
				? 'Chuva forte'
				: 'Chuva moderada'
	);
	const tone = $derived(
		ahead.severity === 'danger' ? 'var(--color-ride-danger-300)' : 'var(--color-ride-alert-300)'
	);
</script>

<div
	class="pointer-events-none absolute inset-x-0 z-[700] flex justify-center px-4"
	style="top: calc(92px + env(safe-area-inset-top));"
	transition:fly={transitions.card}
>
	<div
		class="pointer-events-auto flex max-w-sm items-start gap-3 rounded-2xl border bg-surface-900/95 py-2.5 pl-3 pr-1 shadow-lg backdrop-blur-sm"
		style="border-color: {tone};"
		role="alert"
	>
		{#if ahead.kind === 'wind'}
			<Wind size={20} class="mt-0.5 shrink-0" style="color: {tone};" />
		{:else}
			<CloudRain size={20} class="mt-0.5 shrink-0" style="color: {tone};" />
		{/if}
		<div class="flex flex-col gap-0.5">
			<p class="text-sm font-semibold text-white">{title} em {ahead.distanceKm} km</p>
			<p class="flex flex-wrap items-center gap-x-1.5 text-xs text-surface-200">
				<span class="text-surface-300">~{ahead.etaMinutes} min</span>
				{#if ahead.shelter}
					<span class="flex items-center gap-1">
						· <Fuel size={12} />
						{ahead.shelter.name} em {ahead.shelter.distanceKm} km
					</span>
				{:else if ahead.place}
					<span class="text-surface-300">· perto de {ahead.place}</span>
				{/if}
			</p>
		</div>
		<button
			type="button"
			onclick={onDismiss}
			class="flex h-11 w-11 shrink-0 items-center justify-center text-surface-300"
			aria-label="Dispensar alerta de clima"
		>
			<X size={18} />
		</button>
	</div>
</div>
