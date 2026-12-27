<script lang="ts">
	import type { LaneAdvice } from '../utils/guidance';
	let { guide }: { guide: LaneAdvice } = $props();
	const distance = $derived(Math.max(5, Math.round(guide.distance / 5) * 5));
	const instruction = $derived.by(() => {
		const lanes = guide.lanes;
		const count = lanes.filter((l) => l.valid).length;
		const left = lanes.slice(0, count).every((l) => l.valid);
		const right = lanes.slice(-count).every((l) => l.valid);
		if (count > 1)
			return left
				? count + ' faixas à esquerda'
				: right
					? count + ' faixas à direita'
					: 'Faixas em destaque';
		if (guide.exit) return guide.exit;
		if (left) return 'Fique à esquerda';
		if (right) return 'Fique à direita';
		if (lanes.length === 3) return 'Faixa central';
		return lanes.findIndex((l) => l.valid) + 1 + 'ª faixa da esquerda';
	});
</script>

<div class="guidance" role="status">
	<div class="road" aria-hidden="true">
		{#each guide.lanes as lane}
			<div class="lane" class:active={lane.valid}>
				<svg
					viewBox="0 0 32 44"
					fill="none"
					stroke="currentColor"
					stroke-width={lane.valid ? 4.6 : 2.6}
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					{#each lane.directions as direction}
						<g transform={direction.includes('left') ? 'translate(32 0) scale(-1 1)' : undefined}>
							{#if direction === 'straight'}
								<path d="M16 38V6 M8 14l8-8 8 8" />
							{:else if direction === 'uturn'}
								<path d="M23 38V15a8 8 0 0 0-16 0v9m-5-6 5 6 6-6" />
							{:else if direction.includes('right') || direction.includes('left')}
								{#if direction.startsWith('slight')}
									<path d="M10 38V27Q10 22 14 18L26 6M13 6H26V19" />
								{:else}
									<path d="M9 38V23Q9 15 17 15H27M19 7L27 15 19 23" />
								{/if}
							{:else}
								<path d="M16 36V10" />
							{/if}
						</g>
					{/each}
				</svg>
			</div>
		{/each}
	</div>
	<div class="copy"><strong>{distance} <small>m</small></strong><span>{instruction}</span></div>
</div>

<style>
	.guidance {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
		padding: 0 0 10px;
		margin: 0 0 8px;
		width: 100%;
		border-bottom: 1px solid var(--color-surface-600);
		color: var(--color-ink);
	}
	.road {
		display: flex;
		flex: 1;
		min-width: 0;
		justify-content: center;
	}
	.lane {
		display: grid;
		place-items: center;
		position: relative;
		flex: 1;
		max-width: 42px;
		min-width: 0;
		height: 48px;
		color: var(--color-surface-500);
	}
	.lane + .lane::before {
		content: '';
		position: absolute;
		left: 0;
		top: 5px;
		bottom: 5px;
		border-left: 1px dashed var(--color-surface-600);
	}
	.lane.active {
		color: var(--color-ride-route-300);
		background: color-mix(in srgb, currentColor 11%, transparent);
		border-radius: 9px;
	}
	svg {
		width: 85%;
		max-width: 32px;
	}
	.copy {
		display: grid;
		gap: 2px;
		line-height: 1.15;
	}
	strong {
		font-size: 25px;
		font-weight: 800;
		letter-spacing: -0.5px;
		font-variant-numeric: tabular-nums;
	}
	small {
		font-size: 18px;
	}
	span {
		font-weight: 600;
		font-size: 14px;
	}
	@media (prefers-reduced-motion: no-preference) {
		.active path {
			stroke-dasharray: 72;
			animation: trace-turn 300ms 70ms cubic-bezier(0.3, 0, 0.2, 1) backwards;
		}
	}
	@keyframes trace-turn {
		from {
			stroke-dashoffset: 72;
		}
		to {
			stroke-dashoffset: 0;
		}
	}
</style>
