<script lang="ts">
	import { Sun, Moon, SunMoon } from 'lucide-svelte';
	import { fade } from 'svelte/transition';
	import { transitions } from '#lib/utils/transitions.js';
	import { useTheme, type ThemePreference } from '#lib/stores/theme.svelte.js';
	import { vibrate } from '#lib/utils/haptics.js';

	const theme = useTheme();

	const OPTIONS = [
		{ value: 'light', label: 'Claro', description: 'Melhor leitura sob sol forte', icon: Sun },
		{
			value: 'dark',
			label: 'Escuro',
			description: 'Menos brilho para pilotar à noite',
			icon: Moon
		},
		{
			value: 'system',
			label: 'Automático',
			description: 'Acompanha o tema do aparelho',
			icon: SunMoon
		}
	] as const;

	let selected = $derived(
		OPTIONS.find((option) => option.value === theme.preference) ?? OPTIONS[1]
	);

	function select(value: ThemePreference) {
		if (value === theme.preference) return;
		vibrate();
		theme.setPreference(value);
	}
</script>

<div class="flex flex-col gap-2">
	<span class="text-xs font-medium text-surface-400">Tema do app e do mapa</span>
	<div class="flex flex-col gap-2 rounded-xl bg-surface-700 p-2">
		<div class="theme-options" role="radiogroup" aria-label="Tema do app e do mapa">
			{#each OPTIONS as option}
				{@const Icon = option.icon}
				{@const active = theme.preference === option.value}
				<button
					type="button"
					role="radio"
					aria-checked={active}
					onclick={() => select(option.value)}
					class="theme-option"
					class:theme-option-active={active}
				>
					<Icon size={18} />
					<span>{option.label}</span>
				</button>
			{/each}
		</div>
		{#key selected.value}
			<p class="pb-1 text-center text-xs text-surface-400" in:fade={transitions.quick}>
				{selected.description}
			</p>
		{/key}
	</div>
</div>

<style>
	.theme-options {
		display: flex;
		gap: 4px;
		border-radius: 8px;
		padding: 4px;
		background: color-mix(in oklch, var(--color-surface-800) 70%, transparent);
	}
	.theme-option {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		border-radius: 6px;
		padding: 10px 0;
		color: var(--color-surface-400);
		font-size: 11px;
		font-weight: 500;
		line-height: 1;
		transition:
			background-color 150ms ease,
			color 150ms ease;
	}
	.theme-option-active {
		background: var(--color-ride-route-500);
		color: #fff;
	}
</style>
