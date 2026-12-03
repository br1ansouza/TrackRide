<script lang="ts">
	import { Clock, ChevronDown, CloudRain, Sparkles, Undo2 } from 'lucide-svelte';
	import { slide } from 'svelte/transition';
	import { transitions } from '#lib/utils/transitions.js';
	import type { DepartureOption, RainWindow } from '#lib/services/departurePlanner.js';
	import { formatClock, formatDayClock, formatTime } from '#lib/utils/routeFormat.js';
	import { SCORE_TONES } from '#lib/utils/scoreTones.js';

	interface Props {
		options: DepartureOption[];
		departureAt: number | null;
		suggested: DepartureOption | null;
		rainWindows: RainWindow[];
		currentScore: number;
		onChange: (departAt: number | null) => void;
	}

	let { options, departureAt, suggested, rainWindows, currentScore, onChange }: Props = $props();

	const MIN_BAR_PX = 6;
	const BAR_RANGE_PX = 34;

	let expanded = $state(false);
	let strip = $state<HTMLDivElement>();

	$effect(() => {
		void departureAt;
		if (!expanded || !strip) return;
		strip
			.querySelector('[aria-checked="true"]')
			?.scrollIntoView({ inline: 'center', block: 'nearest' });
	});

	function isSelected(option: DepartureOption): boolean {
		return departureAt === null ? option.immediate : option.departAt === departureAt;
	}

	function choose(option: DepartureOption) {
		onChange(option.immediate ? null : option.departAt);
	}

	function rainRange(window: RainWindow): string {
		if (window.fromKm === window.toKm) {
			return `perto de ${window.fromPlace} · km ${window.fromKm} · ~${formatClock(window.fromAt)}`;
		}
		return `de ${window.fromPlace} a ${window.toPlace} · km ${window.fromKm}–${window.toKm} · ${formatClock(window.fromAt)}–${formatClock(window.toAt)}`;
	}

	function rainAdvice(window: RainWindow): string {
		if (window.waitMinutes === null) return 'Sem brecha nas próximas 3h. Leve capa de chuva.';
		const wait = formatTime(window.waitMinutes);
		return window.fromKm === 0
			? `Sair ~${wait} mais tarde evita a chuva.`
			: `Esperar ~${wait} em ${window.waitPlace} evita a chuva.`;
	}
</script>

<section class="my-1 flex flex-col gap-2" aria-label="Horário de saída">
	<button
		type="button"
		onclick={() => (expanded = !expanded)}
		aria-expanded={expanded}
		class="flex min-h-11 items-center gap-2 rounded-lg bg-surface-700 px-3 py-2 text-left"
	>
		<Clock size={16} class="shrink-0 text-surface-300" />
		<span class="flex-1 text-sm text-surface-200">
			Saída
			<strong class="font-semibold text-white">
				{departureAt === null ? 'agora' : formatDayClock(departureAt)}
			</strong>
		</span>
		<span class="text-xs text-surface-300">Comparar horários</span>
		<ChevronDown
			size={16}
			class="shrink-0 text-surface-300 transition-transform motion-reduce:transition-none {expanded
				? 'rotate-180'
				: ''}"
		/>
	</button>

	{#if suggested}
		<div class="departure-tip flex items-center gap-2 rounded-lg px-3 py-2">
			<Sparkles size={16} class="shrink-0" style="color: var(--color-ride-safe-300);" />
			<p class="flex-1 text-xs leading-snug text-surface-100">
				Saindo <strong class="font-semibold">{formatDayClock(suggested.departAt)}</strong> a nota
				sobe de {currentScore} para
				<strong class="font-semibold" style="color: {SCORE_TONES[suggested.score.color].value};">
					{suggested.score.value}
				</strong>
			</p>
			<button
				type="button"
				onclick={() => choose(suggested)}
				class="btn preset-filled-primary-500 min-h-9 rounded-md px-3 py-1 text-xs font-semibold"
			>
				Usar
			</button>
		</div>
	{:else if departureAt !== null}
		<button
			type="button"
			onclick={() => onChange(null)}
			class="flex min-h-9 items-center gap-1.5 self-start px-1 text-xs font-medium text-surface-300 underline decoration-surface-500 underline-offset-4"
		>
			<Undo2 size={13} />
			Voltar para saída agora
		</button>
	{/if}

	{#if expanded}
		<div
			bind:this={strip}
			class="flex items-end gap-1 overflow-x-auto rounded-lg bg-surface-700 px-2 pb-2 pt-3"
			role="radiogroup"
			aria-label="Nota por horário de saída"
			transition:slide={transitions.quick}
		>
			{#each options as option (option.departAt)}
				{@const selected = isSelected(option)}
				<button
					type="button"
					role="radio"
					aria-checked={selected}
					aria-label="Sair {option.immediate
						? 'agora'
						: formatDayClock(option.departAt)}, nota {option.score.value}"
					onclick={() => choose(option)}
					class="departure-slot flex min-w-9 shrink-0 flex-col items-center gap-1 rounded-md px-1 py-1"
					class:departure-slot-selected={selected}
				>
					<span class="text-[10px] font-semibold text-surface-100">{option.score.value}</span>
					<span class="flex h-10 items-end">
						<span
							class="w-3 rounded-sm"
							style="height: {MIN_BAR_PX +
								(option.score.value / 100) * BAR_RANGE_PX}px; background-color: {SCORE_TONES[
								option.score.color
							].value};"
						></span>
					</span>
					<span class="text-[10px] text-surface-300">
						{option.immediate ? 'agora' : `${new Date(option.departAt).getHours()}h`}
					</span>
				</button>
			{/each}
		</div>
	{/if}

	{#each rainWindows as window (window.fromKm)}
		<div class="flex items-start gap-2 rounded-lg bg-surface-700 px-3 py-2">
			<CloudRain
				size={16}
				class="mt-0.5 shrink-0"
				style="color: {window.severity === 'danger'
					? 'var(--color-ride-danger-300)'
					: 'var(--color-ride-alert-300)'};"
			/>
			<p class="text-xs leading-snug text-surface-200">
				<strong class="font-semibold text-white">
					{window.severity === 'danger' ? 'Chuva forte' : 'Chuva moderada'}
				</strong>
				{rainRange(window)}
				<span class="mt-0.5 block text-surface-300">{rainAdvice(window)}</span>
			</p>
		</div>
	{/each}
</section>

<style>
	.departure-tip {
		background-color: color-mix(in oklch, var(--color-ride-safe-900) 55%, var(--color-surface-800));
	}
	.departure-slot {
		border: 1px solid transparent;
	}
	.departure-slot-selected {
		border-color: var(--color-ride-route-300);
		background-color: color-mix(in oklch, var(--color-ride-route-500) 18%, transparent);
	}
	.departure-slot:focus-visible {
		outline: 2px solid var(--color-ride-route-300);
		outline-offset: 1px;
	}
</style>
