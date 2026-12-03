<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { Tween, prefersReducedMotion } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { CirclePause, CloudSun, Flag, Route, Timer } from 'lucide-svelte';
	import RideReplay from '#lib/components/RideReplay.svelte';
	import SpeedGauge from '#lib/components/SpeedGauge.svelte';
	import type { CreateRouteParams } from '#lib/services/routes.js';
	import type { RideInsights } from '#lib/types/rideSummary.js';
	import { vibrateArrival } from '#lib/utils/haptics.js';
	import { formatClock, formatTime } from '#lib/utils/routeFormat.js';
	import { REVEAL_STAGGER_MS, RIDE_REPLAY_MS, transitions } from '#lib/utils/transitions.js';

	let {
		ride,
		status,
		insights = null,
		onClose,
		onRetry
	}: {
		ride: CreateRouteParams;
		status: 'saving' | 'local' | 'synced' | 'failed';
		insights?: RideInsights | null;
		onClose: () => void;
		onRetry: () => void;
	} = $props();

	const stats = $derived(insights?.stats ?? null);
	const canClose = $derived(status !== 'failed' && status !== 'saving');
	const countDuration = prefersReducedMotion.current ? 0 : RIDE_REPLAY_MS;
	const distance = new Tween(0, { duration: countDuration, easing: cubicOut });
	const minutes = new Tween(0, { duration: countDuration, easing: cubicOut });
	let heading: HTMLHeadingElement;

	let screen: HTMLDivElement;

	onMount(() => {
		const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		vibrateArrival();
		heading.focus();
		distance.target = ride.distance_km ?? 0;
		minutes.target = ride.duration_minutes ?? 0;
		return () => opener?.focus();
	});

	function keepFocusInside(event: KeyboardEvent) {
		if (event.key === 'Escape' && canClose) return onClose();
		if (event.key !== 'Tab') return;
		const focusable = [
			...screen.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex]')
		];
		const first = focusable[0];
		const last = focusable[focusable.length - 1];
		if (!screen.contains(document.activeElement)) {
			event.preventDefault();
			first?.focus();
		} else if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last?.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first?.focus();
		}
	}

	function reveal(order: number) {
		return {
			...transitions.reveal,
			delay: prefersReducedMotion.current ? 0 : RIDE_REPLAY_MS / 3 + order * REVEAL_STAGGER_MS
		};
	}
</script>

<svelte:window onkeydown={keepFocusInside} />

<div
	bind:this={screen}
	class="summary"
	role="dialog"
	aria-modal="true"
	aria-labelledby="ride-summary-title"
	transition:fly={transitions.screen}
>
	<div class="scroll">
		<header>
			<p class="kicker">
				<Flag size={13} />
				{ride.completed ? 'Chegada registrada' : 'Percurso registrado'}
			</p>
			<h2 id="ride-summary-title" bind:this={heading} tabindex="-1">Viagem encerrada</h2>
			<p class="route">{ride.origin_name} → {ride.destination_name}</p>
			{#if stats}
				<p class="when">
					{new Date(stats.startedAt).toLocaleDateString('pt-BR', {
						day: '2-digit',
						month: 'short'
					})} ·
					{formatClock(stats.startedAt)} – {formatClock(stats.endedAt)}
				</p>
			{/if}
		</header>

		<RideReplay pathCoords={ride.path_coords ?? []} />

		<div class="totals">
			<div>
				<strong>{distance.current.toFixed(1)}</strong>
				<span><Route size={13} /> km rodados</span>
			</div>
			<div>
				<strong>{formatTime(Math.round(minutes.current))}</strong>
				<span><Timer size={13} /> tempo total</span>
			</div>
		</div>

		{#if stats}
			<section class="gauge" in:fly={reveal(0)}>
				<SpeedGauge averageKmh={stats.averageMovingKmh} maxKmh={stats.maxSpeedKmh} />
			</section>

			<div class="pair" in:fly={reveal(1)}>
				<section>
					<h3><Timer size={14} /> Em movimento</h3>
					<p class="value">{formatTime(stats.movingMinutes)}</p>
				</section>
				<section>
					<h3><CirclePause size={14} /> Parado</h3>
					<p class="value">{formatTime(stats.stoppedMinutes)}</p>
				</section>
			</div>

			<section in:fly={reveal(2)}>
				<h3><CirclePause size={14} /> Paradas</h3>
				{#if stats.stops.length === 0}
					<p class="muted">Nenhuma parada de 2 minutos ou mais.</p>
				{:else}
					<ul>
						{#each stats.stops as stop (stop.startedAt)}
							<li>
								<span>{formatTime(stop.durationMinutes)}</span>
								<span class="muted">km {stop.distanceKm} · {formatClock(stop.startedAt)}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		{#if insights}
			{#if insights.weather}
				<section in:fly={reveal(4)}>
					<h3><CloudSun size={14} /> Clima previsto</h3>
					<p>
						{insights.weather.minTemp === insights.weather.maxTemp
							? `${insights.weather.minTemp} °C`
							: `${insights.weather.minTemp} a ${insights.weather.maxTemp} °C`}
						<span class="muted">
							· {insights.weather.rainyStretches === 0
								? 'sem chuva prevista'
								: `chuva em ${insights.weather.rainyStretches} ${insights.weather.rainyStretches === 1 ? 'trecho' : 'trechos'}`}
						</span>
					</p>
				</section>
			{/if}

			{#if insights.planned && ride.completed}
				<section in:fly={reveal(5)}>
					<h3><Timer size={14} /> Planejado</h3>
					<p>
						{insights.planned.distanceKm} km em {formatTime(insights.planned.minutes)}
						<span class="muted">· feito em {formatTime(ride.duration_minutes ?? 0)}</span>
					</p>
				</section>
			{/if}
		{/if}
	</div>

	<footer>
		<p class="status" role="status">
			{#if status === 'saving'}Salvando no aparelho…
			{:else if status === 'synced'}Salvo e sincronizado com sua conta.
			{:else if status === 'local'}Salvo no aparelho · aguardando sincronização. Você já pode fechar
				este resumo.
			{:else}Não foi possível salvar no aparelho. Mantenha este resumo aberto e tente novamente para
				preservar o percurso.
			{/if}
		</p>
		{#if status === 'failed'}<button onclick={onRetry}>Tentar salvar novamente</button>
		{:else}<button disabled={status === 'saving'} onclick={onClose}>Fechar resumo</button>{/if}
	</footer>
</div>

<style>
	.summary {
		position: fixed;
		inset: 0;
		z-index: 1200;
		display: flex;
		flex-direction: column;
		background:
			radial-gradient(
				120% 55% at 50% 0%,
				color-mix(in oklch, var(--color-ride-route-500) 22%, transparent),
				transparent 70%
			),
			var(--color-surface-950);
		color: var(--color-surface-100);
	}
	.scroll {
		flex: 1;
		overflow-y: auto;
		width: 100%;
		max-width: 30rem;
		margin: 0 auto;
		padding: calc(20px + env(safe-area-inset-top)) calc(20px + env(safe-area-inset-right)) 16px
			calc(20px + env(safe-area-inset-left));
	}
	.kicker,
	h3,
	.totals span {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		font-weight: 600;
		color: var(--color-surface-300);
	}
	.kicker {
		color: var(--color-ride-route-100);
	}
	h2 {
		margin-top: 6px;
		font-size: 28px;
		font-weight: 700;
		line-height: 1.15;
		outline: none;
	}
	p {
		font-size: 14px;
		line-height: 1.45;
	}
	.route {
		margin-top: 6px;
		color: var(--color-surface-200);
	}
	.when,
	.muted {
		color: var(--color-surface-400);
	}
	.when {
		font-size: 12px;
	}
	.totals {
		display: flex;
		gap: 32px;
		margin: 4px 0 16px;
	}
	.totals strong {
		display: block;
		font-size: 34px;
		line-height: 1.1;
		font-variant-numeric: tabular-nums;
		color: var(--color-surface-50);
	}
	section {
		margin-top: 10px;
		border-radius: 14px;
		padding: 12px 14px;
		background: color-mix(in oklch, var(--color-surface-800) 82%, transparent);
	}
	.gauge {
		padding-top: 18px;
	}
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}
	.value {
		margin-top: 2px;
		font-size: 20px;
		font-weight: 700;
		color: var(--color-surface-50);
	}
	section p,
	ul {
		margin-top: 4px;
	}
	li {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 3px 0;
		font-size: 14px;
	}
	footer {
		width: 100%;
		max-width: 30rem;
		margin: 0 auto;
		padding: 12px calc(20px + env(safe-area-inset-right)) calc(16px + env(safe-area-inset-bottom))
			calc(20px + env(safe-area-inset-left));
		border-top: 1px solid var(--color-surface-800);
	}
	.status {
		margin-bottom: 10px;
		font-size: 13px;
		color: var(--color-surface-300);
	}
	button {
		width: 100%;
		min-height: 48px;
		border-radius: 14px;
		background: var(--color-ride-route-500);
		color: var(--color-surface-50);
		font-weight: 600;
	}
	button:disabled {
		opacity: 0.5;
	}
</style>
