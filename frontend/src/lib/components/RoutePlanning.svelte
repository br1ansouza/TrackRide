<script lang="ts">
	import { ArrowRight } from 'lucide-svelte';

	let {
		planning,
		origin,
		destination
	}: {
		planning: boolean;
		origin: string;
		destination: string;
	} = $props();

	const id = $props.id();
	const road =
		'M34 119 C56 119 51 90 85 90 H119 C154 90 139 126 171 126 C202 126 205 78 178 78 H147 C113 78 117 37 149 37 C185 37 185 62 225 62 H254 C287 62 282 32 321 32';
	const cycle = '2.5s';
</script>

<div class="planner" role="status" aria-atomic="true">
	<svg viewBox="0 0 360 156" aria-hidden="true">
		<defs>
			<linearGradient id="{id}-trail">
				<stop stop-color="var(--color-ride-safe-300)" />
				<stop offset="1" stop-color="var(--color-ride-route-300)" />
			</linearGradient>
			<radialGradient id="{id}-fade">
				<stop stop-color="white" />
				<stop offset="1" stop-color="white" stop-opacity="0" />
			</radialGradient>
			<mask id="{id}-mask"><rect width="360" height="156" fill="url(#{id}-fade)" /></mask>
			<radialGradient id="{id}-beam">
				<stop stop-color="var(--color-ride-route-500)" stop-opacity=".85" />
				<stop offset="1" stop-color="var(--color-ride-route-500)" stop-opacity="0" />
			</radialGradient>
		</defs>

		<g fill="none" stroke="currentColor" mask="url(#{id}-mask)" stroke-width=".85" opacity=".16">
			{#each [0, 10, 20, 30, 40, 50, 60, 70] as offset}
				<path
					d="M-30 122 Q82 97 81 40 T163 0 Q216 20 250 -38"
					transform="translate({-offset} {-offset / 2})"
				/>
				<path
					d="M163 180 Q235 156 225 118 T290 86 Q345 88 376 31"
					transform="translate({offset} {offset / 2})"
				/>
			{/each}
		</g>

		<g fill="none" stroke-linecap="round" stroke-linejoin="round">
			<path d={road} stroke="currentColor" opacity=".11" stroke-width="8" />
			<path
				d={road}
				stroke="currentColor"
				opacity=".36"
				stroke-width="1.4"
				stroke-dasharray="4 6"
			/>
			<path
				d={road}
				stroke="url(#{id}-trail)"
				stroke-width="3.2"
				pathLength="1"
				stroke-dasharray="1 1"
			>
				<animate
					attributeName="stroke-dashoffset"
					values="1;0;0"
					keyTimes="0;.82;1"
					dur={cycle}
					repeatCount="indefinite"
				/>
				<animate
					attributeName="opacity"
					values="1;1;0"
					keyTimes="0;.87;1"
					dur={cycle}
					repeatCount="indefinite"
				/>
			</path>
		</g>
		<circle
			cx="34"
			cy="119"
			r="5"
			fill="var(--color-surface-800)"
			stroke="var(--color-ride-safe-300)"
			stroke-width="2.5"
		/>
		<g transform="translate(321 32)" color="var(--color-ride-route-300)">
			<circle class="arrival" fill="none" stroke="currentColor" stroke-width="1.5">
				<animate
					attributeName="r"
					values="5;5;20"
					keyTimes="0;.82;1"
					dur={cycle}
					repeatCount="indefinite"
				/>
				<animate
					attributeName="opacity"
					values="0;0;.8;0"
					keyTimes="0;.81;.83;1"
					dur={cycle}
					repeatCount="indefinite"
				/>
			</circle>
			<path d="M0 0 Q-9 -10 -9 -16 a9 9 0 1 1 18 0 Q9 -10 0 0Z" fill="currentColor" />
			<circle cy="-16" r="3.2" fill="var(--color-surface-800)" />
		</g>
		<g>
			<animateMotion
				path={road}
				dur={cycle}
				keyPoints="0;1;1"
				keyTimes="0;.82;1"
				calcMode="linear"
				repeatCount="indefinite"
			/>
			<animate
				attributeName="opacity"
				values="0;1;1;0;0"
				keyTimes="0;.04;.82;.87;1"
				dur={cycle}
				repeatCount="indefinite"
			/>
			<circle class="beam" r="16" fill="url(#{id}-beam)" />
			<circle r="4.5" fill="white" stroke="var(--color-ride-route-300)" stroke-width="1.5" />
		</g>
	</svg>

	<div class="copy">
		<p class="text-base font-semibold text-ink">
			{planning ? 'Traçando sua rota…' : 'Consultando o clima…'}
		</p>
		{#if origin && destination}
			<div class="places text-xs text-surface-300">
				<span class="truncate">{origin.split(',')[0]}</span>
				<ArrowRight size={15} class="shrink-0 text-ride-route-300" />
				<span class="truncate">{destination.split(',')[0]}</span>
			</div>
		{/if}
	</div>
</div>

<style>
	.planner {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1.25rem;
		padding: 1.5rem 0 clamp(3rem, 14dvh, 8rem);
	}
	svg {
		width: min(100%, 20rem);
		color: var(--color-surface-200);
	}
	.copy {
		text-align: center;
		max-width: 100%;
	}
	.places {
		margin-top: 0.375rem;
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 0.625rem;
	}
	@media (prefers-reduced-motion: reduce) {
		.arrival {
			display: none;
		}
		.beam {
			opacity: 0.55;
		}
	}
	@media (max-height: 470px) and (orientation: landscape) {
		.planner {
			flex-direction: row;
			padding: 0 0 3rem;
		}
		svg {
			width: min(45%, 46dvh);
		}
		.copy {
			min-width: 0;
		}
	}
</style>
