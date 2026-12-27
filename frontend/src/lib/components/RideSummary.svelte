<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { Tween, prefersReducedMotion } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import {
		CirclePause,
		CloudSun,
		Flag,
		Route,
		Timer,
		Pencil,
		Download,
		Ticket
	} from 'lucide-svelte';
	import { tollPassages } from '#lib/services/rideTolls.js';
	import { renameRide } from '#lib/services/syncQueue.js';
	import { rideImage, saveRideImage } from '#lib/services/shareRide.js';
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
		savedId,
		onRenamed,
		onClose,
		onRetry
	}: {
		ride: CreateRouteParams;
		status: 'saving' | 'local' | 'synced' | 'failed';
		insights?: RideInsights | null;
		savedId?: number;
		onRenamed?: (name: string) => void;
		onClose: () => void;
		onRetry: () => void;
	} = $props();

	const stats = $derived(insights?.stats ?? null);
	let mode = $state<'view' | 'edit' | 'share'>('view');
	let customTitle = $state('');
	let busy = $state(false);
	let error = $state('');
	let savedImage = $state(false);
	let showTrack = $state(true);
	let showMax = $state(true);
	let edited = $state('');
	const title = $derived(customTitle || ride.name);
	const canClose = $derived(!busy && status !== 'failed' && status !== 'saving');
	const tolls = $derived(ride.path_coords?.length ? tollPassages(ride.path_coords) : null);
	const image = $derived(
		stats && (mode === 'share' || busy)
			? rideImage(ride, stats, title, tolls?.length ?? null, showTrack, showMax)
			: ''
	);

	function cancel() {
		error = '';
		mode = 'view';
	}

	async function saveTitle(event: SubmitEvent) {
		event.preventDefault();
		const value = edited.trim();
		if (!value || busy) return;
		busy = true;
		try {
			await renameRide(value, savedId, ride.client_id);
			customTitle = value;
			onRenamed?.(value);
			cancel();
		} catch {
			error = 'Não foi possível alterar o nome. Tente de novo com conexão.';
		} finally {
			busy = false;
		}
	}

	async function saveImage() {
		savedImage = false;
		busy = true;
		error = '';
		try {
			await saveRideImage(image);
			savedImage = true;
			cancel();
		} catch {
			error = 'Não foi possível salvar a imagem.';
		} finally {
			busy = false;
		}
	}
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
		if (event.key === 'Escape' && canClose) return mode === 'view' ? onClose() : cancel();
		if (event.key !== 'Tab') return;
		const focusable = [
			...screen.querySelectorAll<HTMLElement>(
				'button:not(:disabled), input:not(:disabled), [tabindex]'
			)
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
			<h2 class="kicker" id="ride-summary-title" bind:this={heading} tabindex="-1">
				<Flag size={13} /> Viagem encerrada
			</h2>
			<div class="trip-title">
				<h3>{title}</h3>
				{#if mode === 'view' && stats && canClose}
					<button
						type="button"
						class="rename"
						aria-label="Renomear"
						title="Renomear viagem"
						onclick={() => {
							edited = title;
							mode = 'edit';
						}}
					>
						<Pencil size={17} />
					</button>
				{/if}
			</div>
			{#if title !== ride.origin_name + ' → ' + ride.destination_name}
				<p class="when">
					{ride.origin_name}{ride.origin_name === ride.destination_name
						? ''
						: ' → ' + ride.destination_name}
				</p>
			{/if}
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

		{#if mode === 'share'}
			<img class="share-preview" src={image} alt="Prévia do resumo para salvar" />
			<div class="options">
				{#if ride.path_coords?.length}<label>
						<input type="checkbox" bind:checked={showTrack} /> Título e traçado
					</label>{/if}
				<label><input type="checkbox" bind:checked={showMax} /> Velocidade máxima</label>
			</div>
			<p class="muted">A imagem fica no seu aparelho.</p>
		{:else if mode === 'edit'}
			<form onsubmit={saveTitle}>
				<label for="ride-name">Nome da viagem</label>
				<input id="ride-name" maxlength="120" bind:value={edited} required />
				<button type="submit" disabled={busy || !edited.trim()}>Salvar nome</button>
			</form>
		{:else}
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

			{#if stats && tolls?.length}
				<section>
					<h3><Ticket size={14} /> Pedágios identificados</h3>
					<p>{tolls.map((km) => 'km ' + km.toLocaleString('pt-BR')).join(' · ')}</p>
					<p class="muted">Estimativa pelo trajeto e pontos mapeados no Brasil.</p>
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
		{/if}
	</div>

	<footer>
		{#if mode !== 'view'}
			{#if error}<p role="alert">{error}</p>{/if}
			{#if mode === 'share'}<button disabled={busy} onclick={saveImage}>
					Salvar imagem
				</button>{/if}
			<button class="secondary" disabled={busy} onclick={cancel}>Voltar ao resumo</button>
		{:else}
			<p class="status" role="status">
				{#if status === 'saving'}Salvando no aparelho…
				{:else if status === 'synced'}Salvo e sincronizado com sua conta.
				{:else if status === 'local'}Salvo no aparelho · aguardando sincronização. Você já pode
					fechar este resumo.
				{:else}Não foi possível salvar no aparelho. Mantenha este resumo aberto e tente novamente
					para preservar o percurso.
				{/if}
			</p>
			{#if stats && canClose}
				{#if error}<p role="alert">{error}</p>{/if}
				<button class="secondary share" disabled={busy} onclick={saveImage}>
					<Download size={16} />{savedImage ? 'Imagem salva no aparelho' : 'Salvar imagem'}
				</button>
				<button class="customize" disabled={busy} onclick={() => (mode = 'share')}>
					Personalizar imagem
				</button>
			{/if}
			{#if status === 'failed'}<button onclick={onRetry}>Tentar salvar novamente</button>
			{:else}<button disabled={status === 'saving'} onclick={onClose}>Fechar resumo</button>{/if}
		{/if}
	</footer>
</div>

<style>
	.share-preview {
		display: block;
		max-height: 42dvh;
		max-width: 100%;
		margin: 12px auto;
		border-radius: 14px;
	}
	.options {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 18px;
		font-size: 13px;
		margin: 12px 0;
	}
	.options label {
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
	}
	.options input {
		width: 18px;
		height: 18px;
		accent-color: var(--color-ride-route-500);
	}
	form {
		display: grid;
		gap: 14px;
		margin-top: 32px;
	}
	form input {
		background: var(--color-surface-800);
		border-radius: 12px;
		padding: 14px;
		min-width: 0;
		width: 100%;
	}
	button.customize {
		background: transparent;
		color: inherit;
		font-size: 12px;
		min-height: 30px;
		padding: 2px;
	}
	button.share {
		margin-bottom: 8px;
	}
	.trip-title {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 5px 0 4px;
	}
	.trip-title h3 {
		color: var(--color-surface-50);
		display: block;
		min-width: 0;
		overflow-wrap: anywhere;
		font-size: clamp(21px, 6vw, 28px);
		letter-spacing: -0.02em;
		line-height: 1.2;
		font-weight: 720;
	}
	button.rename {
		flex: none;
		display: grid;
		place-items: center;
		width: 40px;
		min-height: 40px;
		border-radius: 50%;
		color: var(--color-ride-route-100);
		background: color-mix(in oklch, var(--color-ride-route-500) 18%, transparent);
	}
	button.secondary {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		background: var(--color-surface-800);
		font-size: 13px;
		color: var(--color-surface-100);
		margin-top: 6px;
	}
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
		outline: none;
	}
	p {
		font-size: 14px;
		line-height: 1.45;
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
		color: #fff;
		font-weight: 600;
	}
	button:disabled {
		opacity: 0.5;
	}
	@media (orientation: landscape) and (max-height: 520px) {
		.summary {
			flex-direction: row;
			align-items: stretch;
		}
		.scroll {
			max-width: none;
			padding-right: 16px;
		}
		footer {
			width: 36%;
			max-width: 330px;
			align-self: center;
			max-height: 100%;
			overflow: auto;
			padding-left: 14px;
			padding-top: calc(14px + env(safe-area-inset-top));
			border-top: 0;
			border-left: 1px solid var(--color-surface-800);
		}
		.share-preview {
			max-height: 60dvh;
		}
	}
</style>
