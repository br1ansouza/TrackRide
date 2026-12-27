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
					stroke-width="3.6"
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
									<path d="M16 38V26Q16 21 19 18L28 8M17 8H28V19" />
								{:else}
									<path d="M16 38V23Q16 15 24 15H29M22 8L29 15 22 22" />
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
		gap: 14px;
		background: #0e2035;
		color: white;
		padding: 9px 16px 9px 9px;
		border-radius: 18px;
		box-shadow: 0 4px 16px #03162736;
		max-width: calc(100vw - 120px);
		border: 1px solid #ffffff24;
	}
	.road {
		display: flex;
		align-items: stretch;
		min-width: 0;
		background: #1b334c;
		border-radius: 11px;
		overflow: hidden;
	}
	.lane {
		width: 34px;
		min-width: 0;
		display: grid;
		place-items: center;
		position: relative;
		color: #90a7bd;
		height: 54px;
	}
	.lane:not(.active) + .lane:not(.active)::before {
		content: '';
		position: absolute;
		left: 0;
		top: 6px;
		bottom: 6px;
		border-left: 1px dashed #7490aa88;
	}
	.lane.active {
		background: #54e4c1;
		color: #062b35;
		border-radius: 9px;
	}
	svg {
		width: 100%;
		max-width: 32px;
	}
	.copy {
		flex: none;
		display: grid;
		gap: 3px;
		line-height: 1.15;
	}
	strong {
		font-size: 26px;
		letter-spacing: -0.5px;
		font-variant-numeric: tabular-nums;
	}
	small {
		font-size: 18px;
	}
	span {
		font-size: 13px;
		font-weight: 600;
		color: #dceafa;
	}
	@media (orientation: landscape) and (min-width: 530px) {
		.guidance {
			position: absolute;
			left: calc(16px + env(safe-area-inset-left));
			bottom: 0;
			max-width: calc(50vw - 116px - env(safe-area-inset-left));
		}
	}
	@media (orientation: landscape) and (max-width: 710px) and (min-width: 530px) {
		.guidance {
			bottom: 60px;
			max-width: 245px;
		}
	}
	@media (max-width: 370px) {
		.guidance {
			gap: 9px;
			padding: 7px 10px 7px 7px;
		}
		span {
			font-size: 12px;
		}
	}
</style>
