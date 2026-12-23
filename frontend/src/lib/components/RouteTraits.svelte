<script lang="ts">
	import { Spline, Waves } from 'lucide-svelte';

	interface Props {
		curvyKm: number | null;
		coastalKm: number | null;
		compact?: boolean;
	}

	let { curvyKm, coastalKm, compact = false }: Props = $props();
</script>

{#if curvyKm !== null || coastalKm !== null}
	<span
		class="flex gap-x-2.5 gap-y-1 text-surface-200 {compact
			? 'flex-wrap items-center text-[11px]'
			: 'flex-col text-xs'}"
	>
		{#if curvyKm !== null}
			<span class="flex items-center gap-1">
				<Spline size={compact ? 11 : 13} style="color: var(--color-ride-alert-300);" />
				{curvyKm} km de curvas
			</span>
		{/if}
		{#if coastalKm !== null}
			<span class="flex items-center gap-1">
				<Waves size={compact ? 11 : 13} style="color: var(--color-ride-route-300);" />
				{coastalKm} km de litoral
			</span>
		{/if}
	</span>
{/if}
