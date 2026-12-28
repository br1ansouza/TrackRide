<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { scale, fade, fly } from 'svelte/transition';
	import { transitions } from '#lib/utils/transitions.js';
	import { X, Compass, Play, Maximize2, LocateFixed, WifiOff } from 'lucide-svelte';
	import ProfilePanel from '#lib/components/ProfilePanel.svelte';
	import RouteHistory from '#lib/components/RouteHistory.svelte';
	import RideSummary from '#lib/components/RideSummary.svelte';
	import { syncStatus } from '#lib/stores/syncStatus.svelte.js';
	import { idbGet, idbPut, idbDelete } from '#lib/utils/idb.js';
	import RouteWeather from '#lib/components/RouteWeather.svelte';
	import RouteAlternatives from '#lib/components/RouteAlternatives.svelte';
	import TrackingOverlay from '#lib/components/TrackingOverlay.svelte';
	import RideAlert from '#lib/components/RideAlert.svelte';
	import { nextRoadAlert } from '#lib/utils/roadAhead.js';
	import type { RoadPoi } from '#lib/services/external/overpass.js';
	import { useWeatherWatch } from '#lib/stores/useWeatherWatch.svelte.js';
	import { classifyRain } from '#lib/services/alerts.js';
	import type { RideInsights } from '#lib/types/rideSummary.js';
	import { toRideInsights, toRideStatsPayload } from '#lib/services/rideSummary.js';
	import { fetchSavedRoute, type SavedRoute } from '#lib/services/routes.js';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import MobileSearch from '#lib/components/MobileSearch.svelte';
	import DesktopHeader from '#lib/components/DesktopHeader.svelte';
	import LocationDisclosure from '#lib/components/LocationDisclosure.svelte';
	import { useMobile } from '#lib/stores/mobile.svelte.js';
	import { useAuth } from '#lib/stores/auth.svelte.js';
	import { useConnectivity } from '#lib/stores/connectivity.svelte.js';
	import { useSettings } from '#lib/stores/settings.svelte.js';
	import { useTheme } from '#lib/stores/theme.svelte.js';
	import { useRouteSearch } from '#lib/stores/useRouteSearch.svelte.js';
	import { rideName } from '#lib/services/rideName.js';
	import { listenForRideActions, rideNotice } from '#lib/services/rideNotice.js';
	import { RideStatsRecorder } from '#lib/services/rideStats.js';
	import { useTracking, type FreeRideDraft } from '#lib/stores/useTracking.svelte.js';
	import { type CreateRouteParams } from '#lib/services/routes.js';
	import {
		enqueueRide,
		flushRides,
		refreshPendingCount,
		type PendingRide
	} from '#lib/services/syncQueue.js';
	import type { LatLng } from '#lib/services/routing.js';
	import { safeTop, safeBottom, safeBottomNav, safeLeft, safeRight } from '#lib/utils/safeArea.js';
	import { haversineM, closestRouteIndex } from '#lib/utils/mapHelpers.js';
	import { vibrateHeavy } from '#lib/utils/haptics.js';
	import { toaster } from '#lib/stores/toaster.js';
	import { isStandaloneBuild } from '#lib/utils/platform.js';

	const mobile = useMobile();
	const auth = useAuth();
	const connectivity = useConnectivity();
	const theme = useTheme();
	const settings = useSettings();
	const route = useRouteSearch();
	const tracking = useTracking();
	let freeId = $state<string | null>(null);
	let pendingFree = $state(false);
	let finishing = $state(false);
	let draft = $state.raw<FreeRideDraft | null>(null);
	let draftReady = $state(false);
	let draftKey = '';
	let loadingDraftFor: number | undefined;
	let warnedStorage = false;
	let freeSummary = $state(false);

	$effect(() => {
		const owner = auth.user?.id;
		if (!owner || auth.loading || loadingDraftFor === owner) return;
		loadingDraftFor = owner;
		draftReady = false;
		draft = null;
		draftKey = 'free-ride:' + owner;
		void idbGet<FreeRideDraft>('cache', draftKey)
			.then((value) => {
				if (owner === auth.user?.id && !tracking.active) draft = value ?? null;
			})
			.catch(() => {})
			.finally(() => {
				if (owner === auth.user?.id) draftReady = true;
			});
	});

	async function saveDraft(value: FreeRideDraft) {
		try {
			await idbPut('cache', draftKey, value);
		} catch {
			if (warnedStorage) return;
			warnedStorage = true;
			toaster.warning({
				title: 'Não foi possível salvar o progresso',
				description: 'Verifique o espaço livre no aparelho.'
			});
		}
	}

	function recordFreeRide(previous?: FreeRideDraft) {
		const id = previous?.id ?? crypto.randomUUID();
		freeId = id;
		draft = null;
		mobile.setTab('map');
		tracking.start(undefined, {
			id,
			draft: previous,
			persist: saveDraft,
			warn: (arrival) => {
				void rideNotice(arrival === null ? null : id + ':' + arrival).catch(() => {
					toaster.warning({
						title: 'Aviso indisponível',
						description: 'Verifique a permissão de notificações do TrackRide.'
					});
				});
			},
			finish: () => void stopTracking(true)
		});
	}

	async function finishDraft() {
		if (!draft || finishing) return;
		const previous = draft;
		draft = null;
		const recorder = new RideStatsRecorder(previous.stats.startedAt, previous.stats);
		const end = recorder.stationarySince ?? previous.stats.lastAt;
		await finishFreeRide(
			previous.id,
			previous.path,
			Math.round(previous.distanceM / 100) / 10,
			recorder.finish(end, previous.distanceM)
		);
	}

	async function finishFreeRide(
		id: string,
		path: LatLng[],
		distanceKm: number,
		stats: NonNullable<RideInsights['stats']>
	) {
		finishing = true;
		const owner = auth.user?.id;
		try {
			const names = await rideName(path, stats.startedAt);
			if (!owner || auth.user?.id !== owner) return;
			const last = path[path.length - 1];
			const details = { stats, planned: null, weather: null };
			insights = details;
			freeSummary = true;
			summaryExploreId = null;
			summary = {
				...names,
				client_id: id,
				origin_coords: [path[0][1], path[0][0]],
				destination_coords: [last[1], last[0]],
				path_coords: path.flatMap(([lat, lon]) => [lon, lat]),
				distance_km: distanceKm,
				duration_minutes: Math.round((stats.endedAt - stats.startedAt) / 60000),
				ride_stats: toRideStatsPayload(details),
				completed: true
			};
			await saveSummary();
		} finally {
			finishing = false;
		}
	}
	const weatherWatch = useWeatherWatch();
	let rerouting = $state(false);
	let roadPois = $state.raw<RoadPoi[]>([]);
	const roadAlert = $derived(
		tracking.roadPosition && !rerouting
			? nextRoadAlert(roadPois, tracking.plannedRoute, tracking.roadPosition)
			: null
	);

	$effect(() => {
		if (!auth.loading && !auth.isLoggedIn) goto('/login');
	});

	onMount(() => {
		void rideNotice(null).catch(() => {});
		const cleanup = listenForRideActions((finish) => {
			if (!freeId || tracking.warning === null) return;
			if (finish) void stopTracking(true);
			else tracking.continueRide();
		});
		const persist = () => tracking.checkpoint(true);
		window.addEventListener('pagehide', persist);
		document.addEventListener('visibilitychange', persist);
		void refreshPendingCount().catch(() => {});
		const interval = setInterval(() => {
			if (auth.isLoggedIn && connectivity.serverReady) void syncPendingRides();
		}, 15000);
		return () => {
			cleanup();
			window.removeEventListener('pagehide', persist);
			document.removeEventListener('visibilitychange', persist);
			persist();
			clearInterval(interval);
			if (tracking.active) tracking.stop();
		};
	});
	$effect(() => {
		if (auth.isLoggedIn && connectivity.serverReady) void syncPendingRides();
	});

	let offlineRestoreAttempted = false;
	let wasOffline = false;

	$effect(() => {
		if (
			offlineRestoreAttempted ||
			connectivity.online ||
			!draftReady ||
			draft ||
			tracking.active ||
			finishing ||
			summary
		)
			return;
		if (auth.loading || !auth.isLoggedIn || !route.mapRef || route.hasRoute) return;
		offlineRestoreAttempted = true;
		route.restoreOfflinePack().then((restored) => {
			if (restored) {
				toaster.info({
					title: 'Modo offline',
					description: route.weatherStale
						? 'Rota carregada do pacote salvo. O clima está desatualizado.'
						: 'Rota carregada do pacote salvo.'
				});
			}
		});
	});

	$effect(() => {
		if (!connectivity.online) {
			wasOffline = true;
			return;
		}
		if (wasOffline) {
			wasOffline = false;
			route.mapRef?.reloadBaseTiles();
			syncPendingRides();
		}
	});

	async function syncPendingRides() {
		if (!auth.isLoggedIn || !connectivity.serverReady) return;
		const synced = await flushRides();
		const currentSummary = summary;
		if (currentSummary && summaryStatus === 'local') {
			const pending = await idbGet('sync-queue', currentSummary.client_id!).catch(() => true);
			if (!pending && summary === currentSummary) summaryStatus = 'synced';
		}
		if (synced > 0 && !summary)
			toaster.success({
				title: 'Percursos sincronizados',
				description: `${synced} percurso(s) enviado(s) ao histórico.`
			});
	}
	let summary = $state<CreateRouteParams | null>(null);
	let summaryStatus = $state<'saving' | 'local' | 'synced' | 'failed'>('saving');
	let summaryExploreId: number | null = null;
	let insights = $state<RideInsights | null>(null);
	async function saveSummary() {
		if (!summary) return;
		summaryStatus = 'saving';
		try {
			await enqueueRide($state.snapshot(summary), summaryExploreId);
			summaryStatus = 'local';
			if (freeSummary) await idbDelete('cache', draftKey).catch(() => {});
			void syncPendingRides();
		} catch {
			summaryStatus = 'failed';
		}
	}

	const ARRIVAL_RADIUS_M = 120;

	$effect(() => {
		route.mapRef?.setNavigating(tracking.active);
	});

	$effect(() => {
		// The speedometer ticks independently. Only GPS observations retarget the map.
		if (tracking.navigation) route.mapRef?.updateNavigation(tracking.navigation);
	});

	$effect(() => {
		if (!settings.rideAlerts) {
			weatherWatch.reset();
			return;
		}
		const position = tracking.snappedPosition ?? tracking.currentPosition;
		if (!tracking.active || !position) return;
		const planned = tracking.plannedRoute.length >= 2 ? tracking.plannedRoute : route.routeCoords;
		void weatherWatch.update(
			planned,
			position,
			tracking.distanceKm * 1000,
			(tracking.navigation?.speedKmh ?? 0) / 3.6
		);
	});

	function showRouteOverview() {
		route.mapRef?.fitRoute();
	}

	function recenterOnPosition() {
		if (tracking.active) {
			route.mapRef?.recenterRider();
			return;
		}
		route.mapRef?.zoomStreet();
	}

	let desktopProfileOpen = $state(false);
	let historyOpen = $state(false);
	let exploreOpen = $state(false);
	let showLocationDisclosure = $state(false);
	const LOCATION_DISCLOSURE_KEY = 'trackride:background-location-disclosure-v2';

	function openHistory() {
		historyOpen = true;
		exploreOpen = false;
		desktopProfileOpen = false;
		if (mobile.isMobile) mobile.setTab('map');
	}

	function openExplore() {
		exploreOpen = true;
		historyOpen = false;
	}

	async function handleReroute(position: LatLng, bearingDeg: number | null) {
		if (!route.mapRef || !route.destCoords) return;
		if (!connectivity.online || !navigator.onLine || rerouting) return;
		const planned = tracking.plannedRoute.length >= 2 ? tracking.plannedRoute : route.routeCoords;
		const riderIndex = closestRouteIndex(planned, position);
		const pendingStops = route.stops.filter(
			(s) => closestRouteIndex(planned, s.coords) >= riderIndex
		);
		rerouting = true;
		try {
			const routeData = await route.mapRef.drawRoute(
				position,
				route.destCoords,
				pendingStops.map((s) => s.coords),
				true,
				bearingDeg
			);
			if (routeData && tracking.active) {
				weatherWatch.reset();
				tracking.updatePlannedRoute(routeData.coords, routeData.lanes);
			}
		} finally {
			rerouting = false;
		}
	}

	function beginTracking() {
		vibrateHeavy();
		if (pendingFree) {
			if (route.originCoords || route.destCoords) route.clearCurrentRoute();
			pendingFree = false;
			recordFreeRide();
			return;
		}
		route.lockSelectedRoute();
		tracking.start({
			plannedRoute: route.routeCoords,
			lanes: route.lanes,
			approachRoute: route.approachRoute?.coords,
			routeOrigin: route.approachEntry ?? route.originCoords ?? undefined,
			onReroute: handleReroute,
			onApproachComplete() {
				route.mapRef?.clearApproachRoute();
			}
		});
		mobile.setTab('map');
	}

	function startTracking(free = false) {
		if (tracking.active || finishing || draft || summary) return;
		pendingFree = free;
		if (isStandaloneBuild && localStorage.getItem(LOCATION_DISCLOSURE_KEY) !== 'accepted') {
			showLocationDisclosure = true;
			return;
		}
		beginTracking();
	}

	function acceptLocationDisclosure() {
		localStorage.setItem(LOCATION_DISCLOSURE_KEY, 'accepted');
		showLocationDisclosure = false;
		beginTracking();
	}

	function buildInsights(stats: RideInsights['stats'], riddenKm: number): RideInsights {
		const destination = route.weatherPoints[route.weatherPoints.length - 1];
		const forecast = route.weatherPoints.filter((point) => point.distanceKm <= riddenKm);
		const temperatures = forecast.map((point) => point.temp);
		return {
			stats,
			planned: destination
				? { distanceKm: destination.distanceKm, minutes: destination.estimatedMinutes }
				: null,
			weather:
				forecast.length > 0
					? {
							minTemp: Math.min(...temperatures),
							maxTemp: Math.max(...temperatures),
							rainyStretches: forecast.filter(
								(point, index) =>
									classifyRain(point.rain) !== null &&
									(index === 0 || classifyRain(forecast[index - 1].rain) === null)
							).length
						}
					: null
		};
	}

	let pastRide = $state<{
		saved?: SavedRoute;
		ride: CreateRouteParams;
		insights: RideInsights;
	} | null>(null);

	function openPendingRide(entry: PendingRide) {
		const ride = entry.routeParams;
		if (ride.ride_stats) pastRide = { ride, insights: toRideInsights(ride.ride_stats) };
	}

	async function openPastRide(saved: SavedRoute) {
		if (!saved.ride_stats) return;
		let path = saved.path_coords;
		if (!path) {
			try {
				path = (await fetchSavedRoute(saved.id)).path_coords;
			} catch {
				toaster.warning({
					title: 'Traçado indisponível',
					description: 'O resumo abre sem o desenho do percurso.'
				});
			}
		}
		pastRide = {
			saved,
			ride: {
				name: saved.name,
				origin_name: saved.origin_name,
				destination_name: saved.destination_name,
				origin_coords: saved.origin_coords,
				destination_coords: saved.destination_coords,
				path_coords: (path ?? []).flat(),
				distance_km: saved.distance_km ?? 0,
				duration_minutes: saved.duration_minutes ?? 0,
				completed: saved.completed
			},
			insights: toRideInsights(saved.ride_stats)
		};
	}

	async function stopTracking(atArrival = false) {
		if (!tracking.active || finishing) return;
		const id = freeId;
		tracking.checkpoint(true);
		freeId = null;
		vibrateHeavy();
		weatherWatch.reset();
		const result = tracking.stop(atArrival);
		route.mapRef?.clearTracking();

		if (result.path.length < 2 || result.distanceKm < 0.1) {
			if (id) await idbDelete('cache', draftKey).catch(() => {});
			toaster.warning({
				title: 'Percurso muito curto',
				description: 'Nenhum percurso registrado.'
			});
			return;
		}

		if (id && result.stats) {
			await finishFreeRide(id, result.path, result.distanceKm, result.stats);
			return;
		}
		freeSummary = false;
		const completed = !!(
			result.positionFresh &&
			result.lastPosition &&
			route.destCoords &&
			haversineM(result.lastPosition, route.destCoords) <= ARRIVAL_RADIUS_M
		);

		const rideInsights = buildInsights(result.stats, result.distanceKm);
		const rideParams: CreateRouteParams = {
			client_id: crypto.randomUUID(),
			name: `${route.originLabel} → ${route.destLabel}`,
			origin_name: route.originLabel,
			destination_name: route.destLabel,
			origin_coords: [result.path[0][1], result.path[0][0]],
			destination_coords: [
				result.path[result.path.length - 1][1],
				result.path[result.path.length - 1][0]
			],
			path_coords: result.path.flatMap((p) => [p[1], p[0]]),
			distance_km: result.distanceKm,
			duration_minutes: result.durationMinutes,
			score: route.score?.value,
			completed,
			ride_stats: toRideStatsPayload(rideInsights)
		};

		summary = rideParams;
		summaryExploreId = route.exploreRouteId;
		insights = rideInsights;
		await saveSummary();
	}

	let weatherSearch = $derived(
		route.planning || route.weatherLoading
			? { planning: route.planning, origin: route.originLabel, destination: route.destLabel }
			: null
	);

	let showRouteAlternatives = $derived(
		route.routeOptions.length > 1 &&
			!tracking.active &&
			!summary &&
			(!mobile.isMobile ||
				(mobile.activeTab === 'map' && !mobile.searchOpen && !historyOpen && !exploreOpen))
	);

	const showRecordButton = $derived(
		draftReady &&
			!draft &&
			!finishing &&
			!summary &&
			!pastRide &&
			!showLocationDisclosure &&
			!route.hasRoute &&
			!route.planning &&
			!route.weatherLoading &&
			(mobile.isMobile || (!route.originCoords && !route.destCoords)) &&
			!tracking.active &&
			!desktopProfileOpen &&
			!historyOpen &&
			!exploreOpen &&
			!mobile.searchOpen &&
			mobile.activeTab === 'map'
	);
	let showStartButton = $derived(
		mobile.isMobile &&
			!summary &&
			route.hasRoute &&
			!tracking.active &&
			(mobile.activeTab === 'map' || mobile.activeTab === 'weather') &&
			!mobile.searchOpen &&
			!historyOpen &&
			!exploreOpen
	);
</script>

{#if auth.loading || !auth.isLoggedIn}
	<div class="flex h-dvh items-center justify-center bg-surface-900">
		<p role="status" class="text-sm text-surface-300">Preparando sua sessão…</p>
	</div>
{:else}
	<div class="flex h-dvh flex-col {mobile.isMobile ? '' : 'h-screen'}">
		{#if !mobile.isMobile && auth.user && !freeId}
			<DesktopHeader
				user={auth.user}
				profileOpen={desktopProfileOpen}
				onOriginSelect={(label, coords) => {
					route.originLabel = label;
					route.originCoords = coords;
				}}
				onDestSelect={(label, coords) => {
					route.destLabel = label;
					route.destCoords = coords;
				}}
				onSearch={route.handleSearch}
				onProfileToggle={() => (desktopProfileOpen = !desktopProfileOpen)}
				onLogout={() => auth.logout()}
				onUserUpdate={(u) => auth.setUser(u)}
				onViewAllRoutes={openHistory}
			/>
		{/if}

		<div class="relative flex min-h-0 flex-1">
			<div
				class={mobile.isMobile ? 'absolute inset-0' : 'flex-1'}
				class:bottom-[52px]={mobile.isMobile && !tracking.active}
			>
				{#await import('#lib/components/Map.svelte')}<p
						class="p-4 text-sm text-surface-300"
						role="status"
					>
						Carregando…
					</p>{:then { default: Map }}
					<Map
						bind:this={route.mapRef}
						recordControl={showRecordButton}
						remaining={tracking.active && !rerouting ? tracking.remaining : null}
						controlsVisible={!mobile.isMobile ||
							(mobile.activeTab === 'map' && !historyOpen && !exploreOpen)}
						theme={theme.mode}
						onAlternativeSelect={route.selectRouteOption}
						onRoadPois={(pois) => (roadPois = pois)}
					/>
				{:catch}<p class="p-4 text-sm text-surface-300">
						Não foi possível carregar este painel. Reabra o app para tentar novamente.
					</p>{/await}

				{#if tracking.active}
					<TrackingOverlay
						waiting={tracking.waiting && !tracking.gpsLost}
						guide={rerouting ? null : tracking.guide}
						distanceKm={tracking.distanceKm}
						elapsed={tracking.elapsedFormatted()}
						speedKmh={tracking.speedKmh}
						free={!!freeId}
						onStop={() => stopTracking(tracking.warning !== null)}
					>
						{#if freeId && tracking.gpsLost}
							<span class="mt-1 text-xs font-medium text-amber-300" role="status">
								Aguardando GPS
							</span>
						{:else if rerouting || tracking.offRoute}
							<span class="mt-1 text-xs font-medium text-amber-300" role="status">
								{rerouting ? 'Recalculando rota' : 'Fora da rota'}
							</span>
						{/if}
					</TrackingOverlay>
					{#if settings.rideAlerts}
						<RideAlert
							hasGuide={!!tracking.guide && !tracking.waiting && !rerouting}
							speedKmh={(tracking.roadPosition?.speedMs ?? 0) * 3.6}
							road={roadAlert}
							weather={weatherWatch.remaining(tracking.distanceKm)}
							onDismiss={weatherWatch.dismiss}
						/>
					{/if}
				{/if}

				{#if showRouteAlternatives}
					<div
						class="pointer-events-none absolute inset-x-0 z-[500]"
						style="top: {safeTop};"
						transition:fade={transitions.quick}
					>
						<RouteAlternatives
							options={route.routeOptions}
							selectedIndex={route.selectedRouteIndex}
							loading={route.weatherLoading}
							weatherFailed={route.weatherFailed}
							score={route.score}
							characters={route.optionCharacters}
							scores={route.optionScores}
							preferenceChosen={route.preferenceChoseRoute}
							onSelect={route.selectRouteOption}
						/>
					</div>
				{/if}

				{#if route.recalculating && !tracking.active}
					<div
						class="pointer-events-none absolute inset-x-0 z-[600] flex justify-center"
						style="top: {safeTop};"
						transition:fade={transitions.quick}
					>
						<div
							class="flex items-center gap-2 rounded-full bg-surface-900/90 px-4 py-2 shadow-lg backdrop-blur-sm"
						>
							<div
								class="h-4 w-4 animate-spin rounded-full border-2 border-surface-400 border-t-primary-400"
							></div>
							<span class="text-sm text-surface-300">Recalculando rota…</span>
						</div>
					</div>
				{/if}

				{#if !connectivity.online}
					<div
						class="pointer-events-none absolute z-[650]"
						style={tracking.active
							? `bottom: ${safeBottom}; left: ${safeLeft};`
							: `top: ${safeTop}; right: ${safeRight};`}
						transition:fade={transitions.quick}
					>
						<div
							class="flex h-8 w-8 items-center justify-center rounded-full bg-surface-900/90 shadow-lg backdrop-blur-sm"
							title="Sem conexão"
						>
							<WifiOff size={15} style="color: var(--color-ride-alert-300);" />
						</div>
					</div>
				{/if}

				{#if !exploreOpen && !tracking.active}
					<div
						class="absolute z-[500] flex flex-col items-center gap-3"
						style="bottom: {safeBottom}; left: {safeLeft};"
					>
						{#if showRecordButton}
							<button
								type="button"
								class="grid h-11 w-11 place-items-center rounded-full bg-[#e33246] text-white shadow-lg active:scale-95"
								title="Gravar pilotagem"
								aria-label="Gravar pilotagem"
								onclick={() => startTracking(true)}
							>
								<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
									<circle
										cx="12"
										cy="12"
										r="10"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
									/>
									<circle cx="12" cy="12" r="6" fill="currentColor" />
								</svg>
							</button>
						{/if}
						<button
							type="button"
							onclick={openExplore}
							class="grid h-11 w-11 place-items-center rounded-full shadow-lg active:scale-95"
							style="background-color: var(--color-ride-route-500);"
							title="Explorar rotas próximas"
						>
							<Compass size={22} class="text-white" />
						</button>
					</div>
				{/if}
				{#if route.hasRoute || tracking.active}
					<div
						class="absolute z-[500] flex flex-col gap-2"
						style="bottom: {safeBottom}; right: {safeRight};"
					>
						{#if !freeId || tracking.distanceKm > 0}
							<button
								type="button"
								onclick={showRouteOverview}
								class="flex h-10 w-10 items-center justify-center rounded-full bg-surface-800/90 shadow-lg backdrop-blur-sm"
								title="Ver rota inteira"
							>
								<Maximize2 size={18} class="text-ink" />
							</button>
						{/if}
						<button
							type="button"
							onclick={recenterOnPosition}
							class="flex h-10 w-10 items-center justify-center rounded-full bg-surface-800/90 shadow-lg backdrop-blur-sm"
							title="Zoom na sua posição"
						>
							<LocateFixed size={18} class="text-ink" />
						</button>
					</div>
				{/if}
			</div>

			{#if !mobile.isMobile}
				{#if exploreOpen}
					<aside class="flex w-80 flex-col gap-2 overflow-y-auto bg-surface-800 p-4">
						{#await import('#lib/components/ExplorePanel.svelte')}<p
								class="p-4 text-sm text-surface-300"
								role="status"
							>
								Carregando…
							</p>{:then { default: ExplorePanel }}
							<ExplorePanel
								onSelect={(r) => {
									exploreOpen = false;
									route.handleSelectExploreRoute(r);
								}}
								onClose={() => (exploreOpen = false)}
							/>
						{:catch}<p class="p-4 text-sm text-surface-300">
								Não foi possível carregar este painel. Reabra o app para tentar novamente.
							</p>{/await}
					</aside>
				{:else if historyOpen}
					<aside class="flex w-80 flex-col gap-2 overflow-y-auto bg-surface-800 p-4">
						<div class="flex items-center justify-between">
							<h2 class="text-lg font-semibold text-ink">Histórico de viagens</h2>
							<button
								type="button"
								onclick={() => (historyOpen = false)}
								class="text-surface-400 hover:text-surface-200"
							>
								<X size={18} />
							</button>
						</div>
						<RouteHistory
							onSelect={(r) => {
								historyOpen = false;
								route.handleSelectSavedRoute(r);
							}}
							onViewSummary={openPastRide}
							onViewPending={openPendingRide}
						/>
					</aside>
				{:else}
					<RouteWeather
						points={route.weatherPoints}
						search={weatherSearch}
						alerts={route.alerts}
						score={route.score}
						onSave={!route.routeSaved ? route.handleSaveRoute : undefined}
						saving={route.saving}
						editing={route.editingRouteId !== null}
						stops={route.stops}
						onAddStop={route.addStop}
						onRemoveStop={route.removeStop}
						onSuggestFuel={route.suggestFuelStops}
						fuelRangeKm={auth.user?.fuel_range_km ?? null}
						onClear={route.clearCurrentRoute}
						approachRoute={route.approachRoute}
						weatherStale={route.weatherStale}
						tileError={route.tileError}
						onDownloadTiles={connectivity.online && !settings.autoOfflineMaps
							? () => route.downloadOfflineTiles()
							: undefined}
						downloadingTiles={route.downloadingTiles}
						tileProgress={route.tileProgress}
						tilesDownloaded={route.tilesDownloaded}
						departureAt={route.departureAt}
						departureOptions={route.departureOptions}
						suggestedDeparture={route.suggestedDeparture}
						rainWindows={route.rainWindows}
						onDepartureChange={route.setDeparture}
						routeTraits={route.routeTraits}
					/>
				{/if}
			{/if}

			{#if mobile.isMobile && !tracking.active}
				{#if route.weatherLoading && !route.recalculating && mobile.activeTab === 'map' && !showRouteAlternatives}
					<div
						class="pointer-events-none absolute inset-x-0 z-[600] flex justify-center"
						style="top: {safeTop};"
						transition:fade={transitions.quick}
					>
						<div
							class="flex items-center gap-2 rounded-full bg-surface-900/90 px-4 py-2 shadow-lg backdrop-blur-sm"
						>
							<div
								class="h-4 w-4 animate-spin rounded-full border-2 border-surface-400 border-t-primary-400"
							></div>
							<span class="text-sm text-surface-300">Buscando clima…</span>
						</div>
					</div>
				{/if}

				{#if mobile.activeTab === 'weather'}
					<div
						class="absolute inset-0 z-[500] overflow-y-auto bg-surface-800"
						style="bottom: calc(52px + env(safe-area-inset-bottom)); padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right)"
						transition:fly={transitions.panel}
					>
						<RouteWeather
							points={route.weatherPoints}
							search={weatherSearch}
							alerts={route.alerts}
							score={route.score}
							mobile
							onSave={!route.routeSaved ? route.handleSaveRoute : undefined}
							saving={route.saving}
							editing={route.editingRouteId !== null}
							stops={route.stops}
							onAddStop={route.addStop}
							onRemoveStop={route.removeStop}
							onSuggestFuel={route.suggestFuelStops}
							fuelRangeKm={auth.user?.fuel_range_km ?? null}
							onClear={route.clearCurrentRoute}
							approachRoute={route.approachRoute}
							weatherStale={route.weatherStale}
							tileError={route.tileError}
							onDownloadTiles={connectivity.online && !settings.autoOfflineMaps
								? () => route.downloadOfflineTiles()
								: undefined}
							downloadingTiles={route.downloadingTiles}
							tileProgress={route.tileProgress}
							tilesDownloaded={route.tilesDownloaded}
							departureAt={route.departureAt}
							departureOptions={route.departureOptions}
							suggestedDeparture={route.suggestedDeparture}
							rainWindows={route.rainWindows}
							onDepartureChange={route.setDeparture}
							routeTraits={route.routeTraits}
						/>
					</div>
				{/if}

				{#if mobile.activeTab === 'profile' && auth.user}
					<div
						class="absolute inset-0 bottom-[52px] z-[500] bg-surface-950"
						transition:fly={transitions.panel}
					>
						<ProfilePanel
							user={auth.user}
							onLogout={() => auth.logout()}
							onUserUpdate={(u) => auth.setUser(u)}
							onViewAllRoutes={openHistory}
						/>
					</div>
				{/if}

				{#if historyOpen}
					<div
						class="absolute inset-0 z-[600] flex flex-col overflow-y-auto bg-surface-800 p-4"
						style="padding-top: {safeTop}; bottom: calc(52px + env(safe-area-inset-bottom)); padding-left: {safeLeft}; padding-right: {safeRight}"
						transition:fly={transitions.panel}
					>
						<div class="flex items-center justify-between pb-3">
							<h2 class="text-lg font-semibold text-ink">Histórico de viagens</h2>
							<button
								type="button"
								onclick={() => (historyOpen = false)}
								class="text-surface-400 hover:text-surface-200"
							>
								<X size={18} />
							</button>
						</div>
						<RouteHistory
							onSelect={(r) => {
								historyOpen = false;
								route.handleSelectSavedRoute(r);
							}}
							onViewSummary={openPastRide}
							onViewPending={openPendingRide}
						/>
					</div>
				{/if}

				{#if exploreOpen}
					<div
						class="absolute inset-0 z-[600] flex flex-col overflow-y-auto bg-surface-800 p-4"
						style="padding-top: {safeTop}; bottom: calc(52px + env(safe-area-inset-bottom)); padding-left: {safeLeft}; padding-right: {safeRight}"
						transition:fly={transitions.panel}
					>
						{#await import('#lib/components/ExplorePanel.svelte')}<p
								class="p-4 text-sm text-surface-300"
								role="status"
							>
								Carregando…
							</p>{:then { default: ExplorePanel }}
							<ExplorePanel
								onSelect={(r) => {
									exploreOpen = false;
									route.handleSelectExploreRoute(r);
								}}
								onClose={() => (exploreOpen = false)}
							/>
						{:catch}<p class="p-4 text-sm text-surface-300">
								Não foi possível carregar este painel. Reabra o app para tentar novamente.
							</p>{/await}
					</div>
				{/if}

				{#if mobile.searchOpen}
					<MobileSearch
						canSearch={route.canSearch}
						loading={!!weatherSearch}
						onOriginSelect={(label, coords) => {
							route.originLabel = label;
							route.originCoords = coords;
						}}
						onDestSelect={(label, coords) => {
							route.destLabel = label;
							route.destCoords = coords;
						}}
						onSearch={route.handleSearch}
						onClose={() => mobile.toggleSearch()}
					/>
				{/if}

				{#if showStartButton}
					<div
						class="pointer-events-none absolute inset-x-0 z-[800] flex justify-center"
						style="bottom: {safeBottomNav};"
						transition:scale={transitions.button}
					>
						<button
							type="button"
							onclick={() => startTracking()}
							class="pointer-events-auto flex items-center gap-2 rounded-full px-5 py-3 shadow-lg"
							style="background-color: var(--color-ride-alert-500);"
						>
							<Play size={18} class="text-white" fill="white" />
							<span class="text-sm font-semibold text-white">Começar rota</span>
						</button>
					</div>
				{/if}

				<BottomNav
					activeTab={mobile.activeTab}
					searchOpen={mobile.searchOpen}
					onTabChange={(tab) => {
						exploreOpen = false;
						historyOpen = false;
						mobile.setTab(tab);
					}}
					onSearchToggle={() => mobile.toggleSearch()}
					hasWeather={!!weatherSearch || route.weatherPoints.length > 0}
				/>
			{/if}
		</div>
	</div>
{/if}

{#if tracking.warning !== null || draft}
	<div class="fixed inset-0 z-[1500] grid place-items-center bg-black/60 p-5">
		<div
			class="w-full max-w-sm rounded-2xl border border-surface-700 bg-surface-900 p-5 text-ink shadow-xl"
			role="alertdialog"
			aria-modal="true"
			aria-labelledby="pause-title"
		>
			<h2 id="pause-title" class="text-lg font-semibold">
				{draft ? 'Pilotagem interrompida' : 'Você está parado há 25 minutos'}
			</h2>
			<p class="my-4 text-sm text-surface-300">
				{draft
					? 'Recuperamos ' +
						(draft.distanceM / 1000).toFixed(1) +
						' km no aparelho. Você pode retomar ou salvar até o último trecho registrado.'
					: 'A gravação termina após 30 minutos de parada. A chegada será registrada no horário em que você parou.'}
			</p>
			<button
				class="w-full rounded-xl bg-primary-500 p-3 font-semibold text-white"
				onclick={() => (draft ? recordFreeRide(draft) : tracking.continueRide())}
			>
				Continuar gravando
			</button>
			<button
				class="mt-2 w-full rounded-xl bg-surface-800 p-3 font-semibold"
				onclick={() => (draft ? finishDraft() : stopTracking(true))}
			>
				Encerrar agora
			</button>
		</div>
	</div>
{:else if finishing && !summary}
	<div
		role="status"
		class="fixed inset-0 z-[1200] grid place-items-center bg-surface-950/80 text-white"
	>
		Preparando o resumo…
	</div>
{/if}

{#if showLocationDisclosure}
	<LocationDisclosure
		onConfirm={acceptLocationDisclosure}
		onCancel={() => (showLocationDisclosure = false)}
	/>
{/if}

{#if summary}
	<RideSummary
		ride={summary}
		status={summaryStatus}
		{insights}
		onClose={() => (summary = null)}
		onRetry={saveSummary}
	/>
{/if}

{#if pastRide && !summary}
	<RideSummary
		ride={pastRide.ride}
		status={pastRide.saved || !syncStatus.pending ? 'synced' : 'local'}
		insights={pastRide.insights}
		savedId={pastRide.saved?.id}
		onRenamed={(name) => {
			if (pastRide?.saved) pastRide.saved.name = name;
			else if (pastRide) pastRide.ride.name = name;
		}}
		onClose={() => (pastRide = null)}
		onRetry={() => (pastRide = null)}
	/>
{/if}

{#if auth.isLoggedIn && syncStatus.pending > 0 && !summary && !tracking.active}
	<div
		class="fixed left-4 right-4 z-[850] mx-auto max-w-sm rounded-xl bg-surface-900 p-3 text-center text-xs text-surface-200 shadow-lg"
		style="bottom: calc(128px + env(safe-area-inset-bottom));"
		role="status"
	>
		<span>
			{syncStatus.pending} viagem(ns) salva(s) no aparelho · {syncStatus.syncing
				? 'sincronizando…'
				: 'aguardando envio'}
		</span>
		{#if syncStatus.error}<p class="mt-1">{syncStatus.error}</p>{/if}
		<button
			class="mt-1 block w-full underline"
			disabled={syncStatus.syncing}
			onclick={async () => {
				if (await connectivity.checkNow()) await syncPendingRides();
			}}
		>
			Tentar sincronizar
		</button>
	</div>
{/if}
