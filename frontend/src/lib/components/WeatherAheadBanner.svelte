<script lang="ts">
	import { CloudRain, Wind, X } from 'lucide-svelte';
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

<div class="flex items-center gap-1.5 text-xs font-medium" role="alert" style:color={tone}>
	{#if ahead.kind === 'wind'}<Wind size={14} />{:else}<CloudRain size={14} />{/if}
	<span>{title} em {ahead.distanceKm} km · ~{ahead.etaMinutes} min</span>
	<button
		type="button"
		onclick={onDismiss}
		class="pointer-events-auto grid size-8 place-items-center"
		aria-label="Dispensar alerta de clima"
	>
		<X size={14} />
	</button>
</div>
{#if ahead.shelter}
	<span class="max-w-52 truncate text-xs text-surface-200">
		{ahead.shelter.name} em {ahead.shelter.distanceKm} km
	</span>
{:else if ahead.place}
	<span class="max-w-52 truncate text-xs text-surface-200">Perto de {ahead.place}</span>
{/if}
