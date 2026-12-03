<script lang="ts">
	import { LoaderCircle, RefreshCw } from 'lucide-svelte';
	import type { RouteData } from '#lib/services/routing.js';
	import type { RouteScore } from '#lib/services/routeScore.js';
	import { formatTime } from '#lib/utils/routeFormat.js';
	import { SCORE_TONES } from '#lib/utils/scoreTones.js';
	import RouteTraits from '#lib/components/RouteTraits.svelte';
	import {
		alternativeName,
		notableTraits,
		type RouteCharacter
	} from '#lib/services/routeCharacter.js';

	interface Props {
		options: RouteData[];
		selectedIndex: number;
		loading: boolean;
		weatherFailed: boolean;
		score: RouteScore | null;
		characters: RouteCharacter[];
		preferenceChosen: boolean;
		onSelect: (index: number) => void;
	}

	let {
		options,
		selectedIndex,
		loading,
		weatherFailed,
		score,
		characters,
		preferenceChosen,
		onSelect
	}: Props = $props();

	const fastest = $derived(options[0]);
	let compared = $state(false);
	let group = $state<HTMLDivElement>();

	$effect(() => {
		void selectedIndex;
		group
			?.querySelector('[aria-checked="true"]')
			?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
	});

	function km(meters: number): number {
		return Math.round(meters / 1000);
	}

	function minutes(seconds: number): number {
		return Math.round(seconds / 60);
	}

	function signed(value: number, unit: (absolute: number) => string): string {
		return `${value < 0 ? '−' : '+'}${unit(Math.abs(value))}`;
	}

	function difference(option: RouteData): string {
		const extraKm = km(option.totalDistance) - km(fastest.totalDistance);
		const extraMinutes = minutes(option.totalDuration) - minutes(fastest.totalDuration);
		const parts = [signed(extraMinutes, formatTime)];
		if (extraKm !== 0) parts.push(signed(extraKm, (value) => `${value} km`));
		return parts.join(' · ');
	}

	function optionName(index: number): string {
		if (index === 0) return 'Mais rápida';
		const distinctName =
			characters[index] && characters[0] ? alternativeName(characters[index], characters[0]) : null;
		if (distinctName) return distinctName;
		return options.length > 2 ? `Alternativa ${index}` : 'Alternativa';
	}

	$effect(() => {
		if (selectedIndex !== 0) compared = true;
	});
</script>

<div class="flex flex-col gap-2">
	<div
		bind:this={group}
		class="flex gap-2 overflow-x-auto px-4 pb-1"
		role="radiogroup"
		aria-label="Escolha seu caminho"
	>
		{#each options as option, index (index)}
			{@const selected = index === selectedIndex}
			<button
				type="button"
				role="radio"
				aria-checked={selected}
				onclick={() => onSelect(index)}
				class="route-option pointer-events-auto flex min-w-[9.75rem] max-w-[13.5rem] shrink-0 flex-col items-start gap-0.5 rounded-xl border px-3 py-2 text-left shadow-lg backdrop-blur-sm"
				class:route-option-selected={selected}
			>
				<span class="flex items-center gap-1.5 text-xs font-semibold text-white">
					<span class="route-option-swatch h-1.5 w-4 rounded-full"></span>
					{optionName(index)}
				</span>
				<span class="text-sm font-semibold text-white">
					{formatTime(minutes(option.totalDuration))} · {km(option.totalDistance)} km
				</span>
				<span class="flex items-center gap-1 text-xs text-surface-300">
					{#if selected && loading}
						<LoaderCircle size={12} class="animate-spin motion-reduce:animate-none" />
						Atualizando clima…
					{:else if selected && weatherFailed}
						<RefreshCw size={12} />
						Sem clima · tentar de novo
					{:else if selected && score}
						<span class="font-semibold" style="color: {SCORE_TONES[score.color].value};">
							Nota {score.value}
						</span>
						· {score.label}
					{:else if index === 0}
						Menor tempo
					{:else}
						{difference(option)}
					{/if}
				</span>
				{#if characters[index]}
					{@const traits = notableTraits(characters[index], option.totalDistance)}
					<RouteTraits curvyKm={traits.curvyKm} coastalKm={traits.coastalKm} compact />
				{/if}
			</button>
		{/each}
	</div>
	{#if preferenceChosen}
		<p class="route-option-hint mx-4 self-start rounded-full px-3 py-1 text-xs text-surface-200">
			Modo Tranquilo: escolhemos o caminho mais prazeroso
		</p>
	{:else if !compared}
		<p class="route-option-hint mx-4 self-start rounded-full px-3 py-1 text-xs text-surface-200">
			Toque no traçado claro ou no cartão para comparar
		</p>
	{/if}
	<p class="sr-only" role="status" aria-live="polite">
		{optionName(selectedIndex)} selecionada{loading
			? ', atualizando clima e nota'
			: score
				? `, nota ${score.value}`
				: ''}
	</p>
</div>

<style>
	.route-option {
		background-color: color-mix(in oklch, var(--color-surface-900) 84%, transparent);
		border-color: color-mix(in oklch, var(--color-surface-400) 35%, transparent);
		transition:
			border-color 150ms ease-out,
			background-color 150ms ease-out,
			transform 150ms ease-out;
	}
	.route-option:active {
		transform: scale(0.97);
	}
	.route-option:focus-visible {
		outline: 2px solid var(--color-ride-route-300);
		outline-offset: 2px;
	}
	.route-option-selected {
		background-color: color-mix(in oklch, var(--color-surface-900) 95%, transparent);
		border-color: var(--color-ride-route-300);
	}
	.route-option-swatch {
		background-color: var(--color-ride-route-100);
		opacity: 0.7;
	}
	.route-option-selected .route-option-swatch {
		background-color: var(--color-ride-route-300);
		opacity: 1;
	}
	.route-option-hint {
		background-color: color-mix(in oklch, var(--color-surface-900) 84%, transparent);
	}
	@media (prefers-reduced-motion: reduce) {
		.route-option {
			transition: none;
		}
	}
</style>
