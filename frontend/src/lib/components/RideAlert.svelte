<script lang="ts">
	import { bumpBadge } from '#lib/utils/bumpSign.js';
	import { CloudRain, Video, Octagon, ChevronDown, X } from 'lucide-svelte';
	import type { WeatherAhead } from '#lib/services/weatherAhead.js';
	import type { RoadAhead } from '#lib/utils/roadAhead.js';

	let {
		road,
		hasGuide,
		speedKmh,
		weather,
		onDismiss
	}: {
		speedKmh: number;
		hasGuide: boolean;
		road: RoadAhead | null;
		weather: WeatherAhead | null;
		onDismiss: () => void;
	} = $props();

	let expanded = $derived.by(() => {
		void key;
		return false;
	});
	const kind = $derived(road?.poi.kind ?? weather?.kind);
	const key = $derived(
		road ? [kind, road.poi.lat, road.poi.lon].join('/') : kind + '/' + weather?.severity
	);
	const danger = $derived(
		road ? kind === 'stop' || kind === 'speed_camera' : weather?.severity === 'danger'
	);
	const limit = $derived(kind === 'speed_camera' ? road?.poi.limitKmh : undefined);
	const urgent = $derived(limit !== undefined && speedKmh >= limit);
	const title = $derived.by(() => {
		switch (kind) {
			case 'speed_camera':
				return limit ? 'Radar · ' + limit + ' km/h' : 'Radar';
			case 'stop':
				return 'Pare';
			case 'traffic_calming':
				return road?.poi.isBump ? 'Lombada' : 'Redutor';
			default:
				return danger ? 'Chuva forte' : 'Chuva';
		}
	});
	const distance = $derived(
		road ? Math.max(5, Math.round(road.distanceM / 5) * 5) + ' m' : weather?.distanceKm + ' km'
	);
</script>

{#if road || weather}
	<div
		class="notice"
		class:hasGuide
		class:danger
		class:camera={kind === 'speed_camera'}
		class:urgent
		class:rain={kind === 'rain'}
		class:stop={kind === 'stop'}
		class:brief={kind === 'stop' || kind === 'traffic_calming'}
	>
		{#key key}
			<div class="glow" aria-hidden="true"></div>
			<span class="sr-only" role="status">{title} à frente</span>
		{/key}
		<div class="ride-badge">
			{#snippet content()}
				<span class="symbol" class:bump={kind === 'traffic_calming'} aria-hidden="true">
					{#if kind === 'traffic_calming'}
						<canvas use:bumpBadge width="96" height="96" class="size-10"></canvas>
					{:else if kind === 'stop'}
						<Octagon size={34} strokeWidth={1.5} fill="#c32827" /><b>{title}</b>
					{:else if kind === 'speed_camera'}
						<Video size={25} strokeWidth={2.5} />
					{:else}
						<CloudRain size={26} strokeWidth={2.5} />
					{/if}
				</span>
				<span class="copy">
					{#if kind !== 'stop'}<span>{title}</span>{/if}<strong>{distance}</strong>
				</span>
			{/snippet}
			{#if road}
				<div class="row">{@render content()}</div>
			{:else if weather}
				<button
					type="button"
					class="row"
					aria-expanded={expanded}
					onclick={() => (expanded = !expanded)}
				>
					{@render content()}
					<ChevronDown size={14} class={expanded ? 'rotate-180' : ''} />
				</button>
				{#if expanded}
					<div class="detail">
						<p>Em cerca de {weather.etaMinutes} min</p>
						{#if weather.shelter}
							<p>{weather.shelter.name} a {weather.shelter.distanceKm} km</p>
						{:else if weather.place}
							<p>Perto de {weather.place}</p>
						{/if}
						<button type="button" class="flex min-h-10 items-center gap-1" onclick={onDismiss}>
							<X size={14} /> Dispensar
						</button>
					</div>
				{/if}
			{/if}
		</div>
	</div>
{/if}

<style>
	.notice {
		--tone: #ffc448;
		--duration: 7s;
		position: absolute;
		inset: 0;
		z-index: 710;
		pointer-events: none;
	}
	.camera .glow {
		animation: none;
		opacity: 0.48;
		transition: opacity 0.25s;
	}
	.camera.urgent .glow {
		opacity: 1;
		border-width: 4px;
		box-shadow: inset 0 0 30px 4px #ff3026;
	}
	.brief {
		--duration: 4s;
	}
	.danger {
		--tone: #ff695c;
	}
	.rain {
		--tone: #ff9b35;
	}
	.rain.danger {
		--tone: #ff732e;
	}
	.stop .glow {
		border-width: 2px;
		box-shadow:
			inset 0 0 10px var(--tone),
			inset 0 0 22px #ff695c60;
	}
	.stop .row {
		gap: 6px;
		padding: 5px 9px 5px 5px;
	}
	.stop .symbol {
		width: 34px;
		height: 34px;
		background: transparent;
		color: white;
	}
	.stop strong {
		font-size: 18px;
	}
	.glow {
		position: absolute;
		inset: 0;
		border: 3px solid var(--tone);
		border-radius: 18px;
		box-shadow:
			inset 0 0 14px 2px var(--tone),
			inset 0 0 38px color-mix(in srgb, var(--tone) 55%, transparent);
		animation: glow var(--duration) ease-out forwards;
	}
	@keyframes glow {
		0% {
			opacity: 0;
		}
		7%,
		72% {
			opacity: 0.95;
		}
		100% {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.glow {
			animation: steady var(--duration) step-end forwards;
		}
	}
	@keyframes steady {
		from {
			opacity: 0.75;
		}
		to {
			opacity: 0;
		}
	}
	.ride-badge {
		position: absolute;
		top: calc(100px + env(safe-area-inset-top));
		right: calc(16px + env(safe-area-inset-right));
		background: #111820;
		color: white;
		border: 1.5px solid var(--tone);
		border-radius: 16px;
		box-shadow: 0 4px 14px #0006;
	}
	@media (orientation: portrait) and (prefers-reduced-motion: no-preference) {
		.ride-badge {
			transition: top 320ms cubic-bezier(0.22, 1, 0.36, 1);
		}
	}
	@media (orientation: portrait), (max-width: 529px) {
		.hasGuide .ride-badge {
			top: calc(166px + env(safe-area-inset-top));
		}
	}
	@media (orientation: landscape) and (min-width: 530px) {
		.ride-badge {
			top: calc(16px + env(safe-area-inset-top));
		}
	}
	.row {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 7px 11px 7px 7px;
		text-align: left;
	}
	button {
		pointer-events: auto;
	}
	.symbol {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		background: var(--tone);
		color: #111820;
		border-radius: 10px;
	}
	.symbol.bump {
		background: transparent;
	}
	.symbol > :global(*) {
		grid-area: 1 / 1;
	}
	.symbol b {
		font-size: 8px;
		text-transform: uppercase;
		font-weight: 950;
	}
	.copy {
		display: grid;
		font-size: 12px;
		line-height: 1.2;
		font-weight: 650;
	}
	strong {
		font-size: 20px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		color: var(--tone);
	}
	.detail {
		max-width: 175px;
		padding: 4px 12px 0;
		font-size: 12px;
		overflow-wrap: anywhere;
	}
	.detail button {
		color: var(--tone);
	}
</style>
