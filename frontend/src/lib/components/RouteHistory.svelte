<script lang="ts">
	import { pendingHistory, type PendingRide } from '#lib/services/syncQueue.js';
	import { syncStatus } from '#lib/stores/syncStatus.svelte.js';
	import {
		Route,
		Clock,
		Trash2,
		ChevronRight,
		Globe,
		Lock,
		ArrowDown,
		ChartNoAxesColumn
	} from 'lucide-svelte';
	import {
		fetchSavedRoutes,
		deleteRoute,
		updateRoute,
		type SavedRoute
	} from '#lib/services/routes.js';
	import { toaster } from '#lib/stores/toaster.js';
	import { stopColor } from '#lib/utils/stopColors.js';
	import { stopIcon } from '#lib/utils/stopIcons.js';

	interface Props {
		limit?: number;
		showViewAll?: boolean;
		onViewAll?: () => void;
		onSelect?: (route: SavedRoute) => void;
		onViewSummary?: (route: SavedRoute) => void;
		onViewPending?: (ride: PendingRide) => void;
	}

	let {
		limit = 0,
		showViewAll = false,
		onViewAll,
		onSelect,
		onViewSummary,
		onViewPending
	}: Props = $props();

	let routes = $state<SavedRoute[]>([]);
	let total = $state(0);
	let loading = $state(true);

	let pending = $state<PendingRide[]>([]);
	let local = $derived(
		pending.filter((entry) => !routes.some((route) => route.client_id === entry.id))
	);
	$effect(() => {
		const count = syncStatus.pending;
		let active = true;
		if (count)
			void pendingHistory()
				.then((entries) => {
					if (active) pending = entries;
				})
				.catch(() => {});
		else pending = [];
		void loadRoutes();
		return () => {
			active = false;
		};
	});

	async function loadRoutes(append = false) {
		loading = true;
		try {
			const data = await fetchSavedRoutes(limit || 20, append ? routes.length : 0);
			routes = append ? [...routes, ...data.routes] : data.routes;
			total = data.total;
		} catch {
			if (navigator.onLine)
				toaster.error({ title: 'Erro', description: 'Não foi possível carregar as rotas.' });
		} finally {
			loading = false;
		}
	}

	async function handleDelete(id: number) {
		try {
			await deleteRoute(id);
			routes = routes.filter((r) => r.id !== id);
			total--;
			toaster.success({ title: 'Rota removida', description: 'A rota foi excluída.' });
		} catch {
			toaster.error({ title: 'Erro', description: 'Não foi possível remover a rota.' });
		}
	}

	async function togglePublic(route: SavedRoute) {
		try {
			await updateRoute(route.id, { public: !route.public });
			route.public = !route.public;
			routes = [...routes];
			toaster.success({
				title: route.public ? 'Rota pública' : 'Rota privada',
				description: route.public
					? 'Outros motociclistas podem ver esta rota.'
					: 'Apenas você pode ver esta rota.'
			});
		} catch (err) {
			const msg = err instanceof Error ? err.message : '';
			if (msg.includes('Já existe')) {
				toaster.warning({
					title: 'Trajeto já compartilhado',
					description: 'Outro motociclista já publicou uma rota com origem e destino semelhantes.'
				});
			} else if (msg.includes('curta')) {
				toaster.warning({
					title: 'Rota muito curta',
					description:
						'Rotas com menos de 2 km não podem ser compartilhadas. A análise de clima não seria relevante.'
				});
			} else if (msg.includes('longa')) {
				toaster.warning({
					title: 'Rota muito longa',
					description:
						'Rotas acima de 1.000 km não podem ser compartilhadas. Divida em etapas menores.'
				});
			} else {
				toaster.error({ title: 'Erro', description: 'Não foi possível alterar a visibilidade.' });
			}
		}
	}

	function formatDate(date: string): string {
		return new Date(date).toLocaleDateString('pt-BR', {
			day: '2-digit',
			month: 'short',
			year: 'numeric'
		});
	}

	function formatDuration(minutes: number | null): string {
		if (!minutes) return '';
		if (minutes < 60) return `${minutes} min`;
		const h = Math.floor(minutes / 60);
		const m = minutes % 60;
		return m > 0 ? `${h}h ${m}min` : `${h}h`;
	}
</script>

<div class="flex flex-col gap-2">
	<span class="text-xs font-medium text-surface-400">
		Histórico de viagens ({total + local.length})
	</span>
	{#each local as entry (entry.id)}
		<button
			type="button"
			class="flex items-center justify-between gap-3 rounded-lg bg-surface-700 p-3 text-left"
			onclick={() => onViewPending?.(entry)}
		>
			<span class="flex min-w-0 flex-col gap-1">
				<strong class="break-words text-sm text-ink">{entry.routeParams.name}</strong>
				<small class="text-xs text-surface-300">
					{entry.routeParams.distance_km} km · Salvo no aparelho
				</small>
			</span>
			<ChartNoAxesColumn size={17} />
		</button>
	{/each}

	{#if loading && routes.length === 0}
		<p class="text-sm text-surface-400">Carregando…</p>
	{:else if routes.length === 0 && !local.length}
		<p class="text-sm text-surface-400">Nenhuma rota salva.</p>
	{:else}
		{#each routes as route}
			<div
				role="button"
				tabindex="0"
				onclick={() => onSelect?.(route)}
				onkeydown={(e) => {
					if (e.key === 'Enter') onSelect?.(route);
				}}
				class="flex items-center gap-3 rounded-lg bg-surface-700 p-3 text-left transition-colors {onSelect
					? 'hover:bg-surface-600'
					: ''}"
			>
				<div class="flex flex-1 flex-col gap-1">
					<div class="flex flex-col text-sm font-medium text-ink">
						{#if route.ride_stats}
							<span class="break-words">{route.name}</span>
							{#if route.name !== route.origin_name + ' → ' + route.destination_name}
								<span class="text-xs text-surface-400">
									{route.origin_name}{route.origin_name === route.destination_name
										? ''
										: ' → ' + route.destination_name}
								</span>
							{/if}
						{:else}
							<span>{route.origin_name}</span>
							<span
								class="flex items-center gap-1 text-xs text-surface-400"
								title={route.completed ? 'Viagem concluída' : 'Viagem não concluída'}
							>
								<ArrowDown
									size={10}
									style="color: var({route.completed
										? '--color-ride-safe-300'
										: '--color-ride-danger-300'});"
								/>
								{route.destination_name}
							</span>
						{/if}
					</div>
					<div class="flex flex-wrap gap-3 text-xs text-surface-400">
						{#if route.distance_km}
							<span class="flex items-center gap-1">
								<Route size={12} />
								{Math.round(route.distance_km)} km
							</span>
						{/if}
						{#if route.duration_minutes}
							<span class="flex items-center gap-1">
								<Clock size={12} />
								{formatDuration(route.duration_minutes)}
							</span>
						{/if}
						<span>{formatDate(route.created_at)}</span>
					</div>
					{#if route.stops?.length > 0}
						<div class="flex flex-wrap gap-1">
							{#each route.stops as stop}
								{@const Icon = stopIcon(stop.stop_type)}
								{@const sc = stopColor(stop.stop_type)}
								<span
									class="flex items-center gap-1 rounded-md bg-surface-600 px-2 py-0.5 text-xs"
									style="color: var({sc.fg});"
								>
									<Icon size={10} />
									{stop.name}
								</span>
							{/each}
						</div>
					{/if}
				</div>
				{#if route.score}
					<span
						class="text-sm font-bold"
						style="color: var({route.score >= 80
							? '--color-ride-safe-300'
							: route.score >= 55
								? '--color-ride-alert-300'
								: '--color-ride-danger-300'});"
					>
						{route.score}
					</span>
				{/if}
				{#if onViewSummary && route.ride_stats}
					<button
						type="button"
						onclick={(e) => {
							e.stopPropagation();
							onViewSummary(route);
						}}
						class="text-surface-300 hover:text-ink"
						title="Ver resumo da viagem"
						aria-label="Ver resumo da viagem"
					>
						<ChartNoAxesColumn size={16} />
					</button>
				{/if}
				{#if !route.ride_stats || route.public}
					<button
						type="button"
						onclick={(e) => {
							e.stopPropagation();
							togglePublic(route);
						}}
						class="text-surface-500 hover:text-surface-300"
						title={route.public ? 'Tornar privada' : 'Tornar pública'}
					>
						{#if route.public}
							<Globe size={16} style="color: var(--color-ride-safe-300);" />
						{:else}
							<Lock size={16} />
						{/if}
					</button>
				{/if}
				<button
					type="button"
					onclick={(e) => {
						e.stopPropagation();
						handleDelete(route.id);
					}}
					class="text-surface-500 hover:text-surface-300"
				>
					<Trash2 size={16} />
				</button>
			</div>
		{/each}

		{#if !limit && routes.length < total}
			<button
				type="button"
				disabled={loading}
				onclick={() => loadRoutes(true)}
				class="rounded-lg py-3 text-sm text-ink"
			>
				{loading ? 'Carregando…' : 'Carregar mais viagens'}
			</button>
		{/if}
		{#if showViewAll && total > (limit || 0)}
			<button
				type="button"
				onclick={onViewAll}
				class="flex items-center justify-center gap-1 rounded-lg py-2 text-sm font-medium"
				style="color: var(--color-ride-route-300);"
			>
				Ver todas ({total})
				<ChevronRight size={14} />
			</button>
		{/if}
	{/if}
</div>
