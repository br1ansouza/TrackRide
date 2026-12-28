import type Map from '#lib/components/Map.svelte';
import type { RouteStopEntry } from '#lib/types/routeStop.js';
import { analyzeRoute, type RouteAlert } from '#lib/services/alerts.js';
import {
	fetchRoute,
	routeDataFromPath,
	type LatLng,
	type RouteData
} from '#lib/services/routing.js';
import {
	calculateRouteScore,
	type RouteScore,
	type RidingPreference
} from '#lib/services/routeScore.js';
import {
	fetchRouteForecasts,
	weatherForDeparture,
	type RouteForecast,
	type WeatherPoint
} from '#lib/services/weather.js';
import { bestDeparture, findRainWindows, planDepartures } from '#lib/services/departurePlanner.js';
import {
	createRoute,
	updateRoute,
	fetchSavedRoute,
	toStopEntries,
	type ExploreRoute,
	type SavedRoute
} from '#lib/services/routes.js';
import {
	describeRoute,
	describeRoutes,
	notableTraits,
	preferredRouteIndex,
	type RouteCharacter
} from '#lib/services/routeCharacter.js';
import { findFuelStops } from '#lib/services/fuelStops.js';
import { savePack, loadPack, WEATHER_TTL_MS } from '#lib/services/offlinePack.js';
import { getCachedUser } from '#lib/services/auth.js';
import { closestRouteIndex, haversineM } from '#lib/utils/mapHelpers.js';
import { getLastPosition } from '#lib/services/geolocation.js';
import { toaster } from '#lib/stores/toaster.js';
import { vibrate } from '#lib/utils/haptics.js';
import { useMobile } from '#lib/stores/mobile.svelte.js';
import { useAuth } from '#lib/stores/auth.svelte.js';
import { useSettings } from '#lib/stores/settings.svelte.js';

export interface ApproachRoute {
	coords: LatLng[];
	distanceKm: number;
	durationMinutes: number;
}

const APPROACH_MIN_M = 200;
const SAVED_PATH_MAX_POINTS = 4000;

function compactPath(coords: LatLng[], maxPoints: number): LatLng[] {
	if (coords.length <= maxPoints) return coords;
	return Array.from(
		{ length: maxPoints },
		(_, index) => coords[Math.round((index * (coords.length - 1)) / (maxPoints - 1))]
	);
}

export function useRouteSearch() {
	const mobile = useMobile();
	const auth = useAuth();
	const settings = useSettings();

	let originCoords = $state<LatLng | null>(null);
	let destCoords = $state<LatLng | null>(null);
	let originLabel = $state('');
	let destLabel = $state('');
	let mapRef = $state<ReturnType<typeof Map>>();
	let weatherPoints = $state<WeatherPoint[]>([]);
	let planning = $state(false);
	let weatherLoading = $state(false);
	let recalculating = $state(false);
	let alerts = $state<RouteAlert[]>([]);
	let score = $state<RouteScore | null>(null);
	let saving = $state(false);
	let routeSaved = $state(false);
	let stops = $state<RouteStopEntry[]>([]);
	let lanes = $state.raw<RouteData['lanes']>();
	let routeCoords = $state.raw<LatLng[]>([]);
	let approachRoute = $state<ApproachRoute | null>(null);
	let exploreRouteId = $state<number | null>(null);
	let editingRouteId = $state<number | null>(null);
	let weatherSavedAt = $state<number | null>(null);
	let approachEntry = $state<LatLng | null>(null);
	let downloadingTiles = $state(false);
	let tileProgress = $state(0);
	let tilesDownloaded = $state(false);
	let routeOptions = $state.raw<RouteData[]>([]);
	let selectedRouteIndex = $state(0);
	let weatherFailed = $state(false);
	let weatherRequestVersion = 0;
	let routeRequestVersion = 0;
	let discovery: AbortController | undefined;
	$effect(() => () => discovery?.abort());
	let tileRefreshPending = false;
	let tileRefreshNotify = false;
	const weatherByOption = new WeakMap<
		RouteData,
		{ forecasts: RouteForecast[]; fetchedAt: number }
	>();
	let optionCharacters = $state.raw<RouteCharacter[]>([]);
	let routeCharacter = $state.raw<RouteCharacter | null>(null);
	let routeDistanceM = $state(0);
	let preferenceChoseRoute = $state(false);
	let forecastsReady = $state(0);
	let routeForecasts = $state.raw<RouteForecast[]>([]);
	let departureAt = $state<number | null>(null);
	let planningNow = $state(Date.now());

	let canSearch = $derived(!!originCoords && !!destCoords);
	let hasRoute = $derived(routeCoords.length >= 2);
	let departureOptions = $derived(
		planDepartures(
			routeForecasts,
			(auth.user?.riding_preference ?? 'mixed') as RidingPreference,
			planningNow
		)
	);
	let suggestedDeparture = $derived(
		score && departureAt === null ? bestDeparture(departureOptions, score.value) : null
	);
	let rainWindows = $derived(findRainWindows(routeForecasts, departureAt ?? planningNow));
	let optionScores = $derived.by(() => {
		void forecastsReady;
		const departAt = departureAt ?? planningNow;
		const preference = (auth.user?.riding_preference ?? 'mixed') as RidingPreference;
		return routeOptions.map((option) => {
			const cached = weatherByOption.get(option);
			return cached && planningNow - cached.fetchedAt < WEATHER_TTL_MS
				? calculateRouteScore(weatherForDeparture(cached.forecasts, departAt), preference)
				: null;
		});
	});
	let routeTraits = $derived(routeCharacter ? notableTraits(routeCharacter, routeDistanceM) : null);
	let weatherStale = $derived(
		weatherSavedAt !== null && Date.now() - weatherSavedAt > WEATHER_TTL_MS
	);

	$effect(() => {
		const pref = auth.user?.riding_preference;
		if (weatherPoints.length > 0 && pref) {
			score = calculateRouteScore(weatherPoints, pref as RidingPreference);
		}
	});

	function resetWeather() {
		discovery?.abort();
		planning = false;
		weatherPoints = [];
		routeCoords = [];
		alerts = [];
		score = null;
		routeSaved = false;
		approachRoute = null;
		approachEntry = null;
		weatherSavedAt = null;
		tilesDownloaded = false;
		routeForecasts = [];
		departureAt = null;
		optionCharacters = [];
		routeCharacter = null;
		preferenceChoseRoute = false;
		routeOptions = [];
		selectedRouteIndex = 0;
		weatherFailed = false;
		weatherRequestVersion++;
		weatherLoading = false;
	}

	function persistPack(routeData: RouteData) {
		const owner = getCachedUser();
		if (!originCoords || !destCoords || !owner) return;
		savePack({
			userId: owner.id,
			originLabel,
			destLabel,
			originCoords: $state.snapshot(originCoords),
			destCoords: $state.snapshot(destCoords),
			stops: $state.snapshot(stops),
			routeData,
			weatherPoints: $state.snapshot(weatherPoints),
			editingRouteId,
			exploreRouteId,
			savedAt: Date.now()
		});
	}

	async function computeApproach(routeOrigin: LatLng): Promise<void> {
		const pos = getLastPosition();
		if (!pos) return;
		const dlat = pos[0] - routeOrigin[0];
		const dlon = pos[1] - routeOrigin[1];
		const approxM = Math.sqrt(dlat * dlat + dlon * dlon) * 111_320;
		if (approxM < APPROACH_MIN_M) return;

		const data = await fetchRoute(pos, routeOrigin);
		if (!data) return;
		approachRoute = {
			coords: data.coords,
			distanceKm: Math.round(data.totalDistance / 100) / 10,
			durationMinutes: Math.round(data.totalDuration / 60)
		};
		mapRef?.drawApproachRoute(data.coords);
	}

	async function processWeather(routeData: RouteData) {
		const version = ++weatherRequestVersion;
		lanes = routeData.lanes;
		routeCoords = routeData.coords;
		routeDistanceM = routeData.totalDistance;
		routeCharacter = null;
		describeRoute(routeData.coords)
			.then((character) => {
				if (version === weatherRequestVersion) routeCharacter = character;
			})
			.catch((error) => console.error('Falha ao descrever a rota:', error));
		persistPack(routeData);
		weatherLoading = true;
		weatherFailed = false;
		try {
			const weatherStops = stops.map((s) => ({
				coords: s.coords,
				stopType: s.stopType,
				name: s.name
			}));
			const cached = weatherByOption.get(routeData);
			const fresh = cached && Date.now() - cached.fetchedAt < WEATHER_TTL_MS ? cached : null;
			const forecasts =
				fresh?.forecasts ??
				(await fetchRouteForecasts(
					routeData,
					{ origin: originLabel, destination: destLabel },
					weatherStops
				));
			const fetchedAt = fresh?.fetchedAt ?? Date.now();
			if (version !== weatherRequestVersion) return;
			if (forecasts.length === 0) {
				weatherFailed = true;
				toaster.warning({
					title: 'Clima indisponível',
					description: 'Não foi possível obter dados de clima para esta rota.'
				});
				return;
			}
			weatherByOption.set(routeData, { forecasts, fetchedAt });
			forecastsReady++;
			void preloadOtherOptions(routeData);
			routeForecasts = forecasts;
			planningNow = Date.now();
			if (departureAt !== null && departureAt < planningNow) departureAt = null;
			applyDepartureWeather();
			routeSaved = false;
			weatherSavedAt = fetchedAt;
			persistPack(routeData);
			tilesDownloaded = false;
			if (settings.autoOfflineMaps) downloadOfflineTiles(false);
		} catch {
			if (version !== weatherRequestVersion) return;
			weatherFailed = true;
			toaster.error({
				title: 'Erro ao buscar clima',
				description: 'Falha na comunicação com o serviço de clima.'
			});
		} finally {
			if (version === weatherRequestVersion) weatherLoading = false;
		}
	}

	async function preloadOtherOptions(selected: RouteData) {
		const requestVersion = routeRequestVersion;
		for (const option of routeOptions) {
			if (option === selected || weatherByOption.has(option)) continue;
			const forecasts = await fetchRouteForecasts(option, {
				origin: originLabel,
				destination: destLabel
			}).catch((error): RouteForecast[] => {
				console.error('Falha ao pré-carregar o clima da alternativa:', error);
				return [];
			});
			if (requestVersion !== routeRequestVersion) return;
			if (forecasts.length === 0) continue;
			weatherByOption.set(option, { forecasts, fetchedAt: Date.now() });
			forecastsReady++;
		}
	}

	function applyDepartureWeather() {
		planningNow = Date.now();
		if (departureAt !== null && departureAt < planningNow) departureAt = null;
		weatherPoints = weatherForDeparture(routeForecasts, departureAt ?? planningNow);
		mapRef?.showWeatherMarkers(weatherPoints);
		mapRef?.showRouteConditions(routeCoords, weatherPoints);
		alerts = analyzeRoute(weatherPoints);
		score = calculateRouteScore(weatherPoints, ridingPreference());
	}

	function ridingPreference(): RidingPreference {
		return (auth.user?.riding_preference ?? 'mixed') as RidingPreference;
	}

	function setDeparture(departAt: number | null) {
		if (routeForecasts.length === 0) return;
		vibrate();
		planningNow = Date.now();
		departureAt = departAt !== null && departAt > planningNow ? departAt : null;
		applyDepartureWeather();
	}

	function lockSelectedRoute() {
		discovery?.abort();
		const selected = routeOptions[selectedRouteIndex];
		const character = optionCharacters[selectedRouteIndex];
		routeOptions = selected ? [selected] : [];
		optionCharacters = character ? [character] : [];
		selectedRouteIndex = 0;
		mapRef?.hideRouteAlternatives();
	}

	async function selectRouteOption(index: number) {
		const option = routeOptions[index];
		if (!option || !mapRef) return;
		if (index === selectedRouteIndex) {
			if (weatherFailed && !weatherLoading) await processWeather(option);
			return;
		}
		vibrate();
		preferenceChoseRoute = false;
		selectedRouteIndex = index;
		routeForecasts = [];
		weatherPoints = [];
		alerts = [];
		score = null;
		routeSaved = false;
		weatherSavedAt = null;
		mapRef.showRouteOption(routeOptions, index);
		if (stops.length > 0) mapRef.showStopMarkers(stops);
		await processWeather(option);
	}

	async function revealAlternatives(
		pending: Promise<RouteData[]>,
		primary: RouteData,
		signal: AbortSignal
	) {
		const options = await pending;
		const index = options.indexOf(primary);
		if (index < 0 || signal.aborted || !mapRef || routeOptions[selectedRouteIndex] !== primary)
			return;
		routeOptions = options;
		selectedRouteIndex = index;
		optionCharacters = [];
		mapRef.revealAlternatives(options, index);
		if (!weatherLoading) void preloadOtherOptions(primary);
		const characters = await describeRoutes(options).catch(() => []);
		if (!signal.aborted) optionCharacters = characters;
	}

	async function executeRoute(isRecalc = false) {
		if (!originCoords || !destCoords || !mapRef) return;
		const version = ++routeRequestVersion;
		discovery?.abort();
		discovery = new AbortController();
		const { signal } = discovery;
		planning = !isRecalc;
		recalculating = isRecalc;

		try {
			const waypoints = stops.map((s) => s.coords);
			const plan = await mapRef.drawRouteOptions(originCoords, destCoords, waypoints, signal);
			const options = plan?.options ?? [];
			if (version !== routeRequestVersion) return;
			const routeData = options[0];
			routeOptions = [];
			selectedRouteIndex = 0;
			if (!routeData) {
				toaster.error({
					title: 'Rota indisponível',
					description: 'Não foi possível traçar a rota.'
				});
				return;
			}

			const distanceKm = routeData.totalDistance / 1000;
			if (distanceKm < 2) {
				mapRef.hideRouteAlternatives();
				toaster.warning({
					title: 'Rota muito curta',
					description: 'A rota precisa ter no mínimo 2 km para análise de clima.'
				});
				return;
			}
			if (distanceKm > 1000) {
				mapRef.hideRouteAlternatives();
				toaster.warning({
					title: 'Rota muito longa',
					description: 'A rota não pode ultrapassar 1.000 km.'
				});
				return;
			}

			const characters = await describeRoutes(options).catch((error): RouteCharacter[] => {
				console.error('Falha ao descrever as rotas:', error);
				return [];
			});
			if (version !== routeRequestVersion) return;
			const preferred = isRecalc ? 0 : preferredRouteIndex(characters, ridingPreference());
			const chosenRoute = options[preferred];
			optionCharacters = characters;
			routeOptions = options;
			selectedRouteIndex = preferred;
			preferenceChoseRoute = preferred !== 0;
			if (preferred !== 0) mapRef.showRouteOption(options, preferred);
			if (mobile.isMobile && (options.length > 1 || (plan?.additional && !isRecalc)))
				mobile.setTab('map');
			if (stops.length > 0) mapRef.showStopMarkers(stops);
			planning = false;
			if (plan?.additional) void revealAlternatives(plan.additional, chosenRoute, signal);
			await processWeather(chosenRoute);
		} finally {
			if (version === routeRequestVersion) {
				planning = false;
				recalculating = false;
			}
		}
	}

	async function handleSearch() {
		if (!originCoords || !destCoords || !mapRef) return;
		stops = [];
		editingRouteId = null;
		resetWeather();
		if (mobile.isMobile) mobile.setTab('weather');
		await executeRoute();
	}

	function addStop(stop: RouteStopEntry) {
		stops = [...stops, stop];
		executeRoute(true);
	}

	function removeStop(index: number) {
		stops = stops.filter((_, i) => i !== index);
		executeRoute(true);
	}

	async function suggestFuelStops(intervalKm: number) {
		if (routeCoords.length < 2) return;

		const {
			stops: fuelStops,
			missedPoints,
			lookupFailedPoints
		} = await findFuelStops(routeCoords, intervalKm, stops);
		if (fuelStops.length === 0) {
			if (lookupFailedPoints > 0) {
				toaster.warning({
					title: 'Consulta de postos indisponível',
					description: 'Não foi possível consultar os postos agora. Tente novamente em instantes.'
				});
			} else if (missedPoints === 0) {
				toaster.info({
					title: 'Rota já coberta',
					description: `As paradas atuais já cobrem o trajeto a cada ${intervalKm} km.`
				});
			} else {
				toaster.warning({
					title: 'Nenhum posto adequado encontrado',
					description: 'Não foi encontrado um posto com acesso seguro no sentido da rota.'
				});
			}
			return;
		}

		const merged = [...stops, ...fuelStops];
		merged.sort(
			(a, b) => closestRouteIndex(routeCoords, a.coords) - closestRouteIndex(routeCoords, b.coords)
		);
		stops = merged;

		toaster.success({
			title: 'Paradas de abastecimento',
			description:
				missedPoints + lookupFailedPoints > 0
					? `${fuelStops.length} posto(s) adicionado(s). ${missedPoints + lookupFailedPoints} ponto(s) não atendido(s).`
					: `${fuelStops.length} posto(s) adicionado(s) ao trajeto.`
		});
		await executeRoute(true);
	}

	function clearCurrentRoute() {
		resetWeather();
		stops = [];
		originCoords = null;
		destCoords = null;
		originLabel = '';
		destLabel = '';
		exploreRouteId = null;
		editingRouteId = null;
		routeRequestVersion++;
		recalculating = false;
		mapRef?.clearRoute();
	}

	async function loadStoredGeometry(saved: SavedRoute): Promise<RouteData | null> {
		if (saved.client_id || exploreRouteId !== null) return null;
		let path = saved.path_coords;
		if (!path) {
			try {
				path = (await fetchSavedRoute(saved.id)).path_coords;
			} catch {
				toaster.warning({
					title: 'Caminho salvo indisponível',
					description: 'Não foi possível carregar o traçado salvo. A rota foi recalculada.'
				});
				return null;
			}
		}
		if (!path || path.length < 2) return null;
		return routeDataFromPath(
			path.map(([lon, lat]): LatLng => [lat, lon]),
			(saved.duration_minutes ?? 0) * 60
		);
	}

	async function loadSavedRoute(saved: SavedRoute): Promise<RouteData | null> {
		if (!mapRef) return null;

		const origin: LatLng = [saved.origin_coords[1], saved.origin_coords[0]];
		const dest: LatLng = [saved.destination_coords[1], saved.destination_coords[0]];
		originCoords = origin;
		destCoords = dest;
		originLabel = saved.origin_name;
		destLabel = saved.destination_name;
		stops = toStopEntries(saved.stops);
		resetWeather();
		const version = ++routeRequestVersion;
		recalculating = false;

		const storedRoute = await loadStoredGeometry(saved);
		if (version !== routeRequestVersion) return null;
		if (storedRoute) await mapRef.drawStoredRoute(origin, dest, storedRoute);
		const routeData =
			storedRoute ??
			(await mapRef.drawRoute(
				origin,
				dest,
				stops.map((s) => s.coords)
			));
		if (version !== routeRequestVersion) return null;
		if (!routeData) {
			toaster.error({ title: 'Rota indisponível', description: 'Não foi possível traçar a rota.' });
			return null;
		}
		if (stops.length > 0) mapRef.showStopMarkers(stops);
		return routeData;
	}

	async function handleSelectExploreRoute(route: ExploreRoute) {
		exploreRouteId = route.id;
		editingRouteId = null;
		const routeData = await loadSavedRoute(route);
		if (!routeData || !originCoords) return;
		await computeApproach(originCoords);
		if (mobile.isMobile) mobile.setTab('map');
		await processWeather(routeData);
	}

	async function handleSelectSavedRoute(saved: SavedRoute) {
		editingRouteId = saved.id;
		exploreRouteId = null;
		const routeData = await loadSavedRoute(saved);
		if (!routeData) return;
		if (mobile.isMobile) mobile.setTab('weather');
		await processWeather(routeData);
	}

	async function restoreOfflinePack(): Promise<boolean> {
		if (!mapRef) return false;
		const pack = await loadPack();
		if (!pack) return false;
		if (pack.userId !== undefined && pack.userId !== getCachedUser()?.id) return false;

		originCoords = pack.originCoords;
		destCoords = pack.destCoords;
		originLabel = pack.originLabel;
		destLabel = pack.destLabel;
		stops = pack.stops;
		editingRouteId = pack.editingRouteId;
		exploreRouteId = pack.exploreRouteId;

		await mapRef.drawStoredRoute(pack.originCoords, pack.destCoords, pack.routeData);
		if (pack.stops.length > 0) mapRef.showStopMarkers(pack.stops);

		weatherPoints = pack.weatherPoints;
		lanes = pack.routeData.lanes;
		routeCoords = pack.routeData.coords;
		mapRef.showWeatherMarkers(pack.weatherPoints);
		mapRef.showRouteConditions(pack.routeData.coords, pack.weatherPoints);
		alerts = analyzeRoute(pack.weatherPoints);
		score = pack.weatherPoints.length
			? calculateRouteScore(
					pack.weatherPoints,
					(auth.user?.riding_preference ?? 'mixed') as RidingPreference
				)
			: null;
		weatherSavedAt = pack.savedAt;
		routeSaved = true;
		drawStraightApproach(pack.routeData.coords);
		return true;
	}

	function drawStraightApproach(coords: LatLng[]) {
		const pos = getLastPosition();
		if (!pos || !mapRef || coords.length === 0) return;
		const entry = coords[closestRouteIndex(coords, pos)];
		const distM = haversineM(pos, entry);
		if (distM < APPROACH_MIN_M) return;
		approachEntry = entry;
		approachRoute = {
			coords: [pos, entry],
			distanceKm: Math.round(distM / 100) / 10,
			durationMinutes: Math.round((distM / 1000 / 40) * 60)
		};
		mapRef.drawApproachRoute([pos, entry]);
	}

	async function downloadOfflineTiles(notify: boolean = true) {
		if (routeCoords.length < 2) return;
		if (downloadingTiles) {
			tileRefreshPending = true;
			tileRefreshNotify ||= notify;
			return;
		}
		downloadingTiles = true;
		tileProgress = 0;
		try {
			const { prefetchRouteTiles } = await import('#lib/services/offlineTiles.js');
			const result = await prefetchRouteTiles(routeCoords, (done, total) => {
				tileProgress = Math.round((done / total) * 100);
			});
			if (tileRefreshPending) {
				tilesDownloaded = false;
			} else if (result.failed > 0) {
				toaster.warning({
					title: 'Mapa offline incompleto',
					description: `${result.failed} de ${result.total} blocos falharam. Tente novamente com conexão estável.`
				});
			} else {
				tilesDownloaded = true;
				if (notify) {
					toaster.success({
						title: 'Mapa offline pronto',
						description: 'O mapa ao longo da rota foi salvo no aparelho.'
					});
				}
			}
		} catch {
			if (notify) {
				toaster.error({
					title: 'Falha no download',
					description: 'Não foi possível baixar o mapa da rota.'
				});
			}
		} finally {
			downloadingTiles = false;
			if (tileRefreshPending) {
				const notifyRefresh = tileRefreshNotify;
				tileRefreshPending = false;
				tileRefreshNotify = false;
				void downloadOfflineTiles(notifyRefresh);
			}
		}
	}

	async function handleSaveRoute() {
		if (!originCoords || !destCoords || !score) return;
		saving = true;
		try {
			const stopsAttributes = stops.map((s, i) => ({
				name: s.name,
				stop_type: s.stopType,
				sort_order: i,
				position: [s.coords[1], s.coords[0]] as [number, number]
			}));

			const routeParams = {
				name: `${originLabel} → ${destLabel}`,
				origin_name: originLabel,
				destination_name: destLabel,
				origin_coords: [originCoords[1], originCoords[0]] as [number, number],
				destination_coords: [destCoords[1], destCoords[0]] as [number, number],
				path_coords: compactPath(routeCoords, SAVED_PATH_MAX_POINTS).flatMap((point) => [
					point[1],
					point[0]
				]),
				distance_km:
					weatherPoints.length > 0 ? weatherPoints[weatherPoints.length - 1].distanceKm : undefined,
				duration_minutes:
					weatherPoints.length > 0
						? weatherPoints[weatherPoints.length - 1].estimatedMinutes
						: undefined,
				score: score.value,
				route_stops_attributes: stopsAttributes
			};

			if (editingRouteId) {
				await updateRoute(editingRouteId, routeParams);
				routeSaved = true;
				toaster.success({
					title: 'Rota atualizada',
					description: 'As alterações foram salvas no histórico.'
				});
			} else {
				await createRoute(routeParams);
				routeSaved = true;
				toaster.success({
					title: 'Rota salva',
					description: 'A rota foi adicionada ao seu histórico.'
				});
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : '';
			if (msg.includes('já existe')) {
				routeSaved = true;
				toaster.warning({
					title: 'Rota duplicada',
					description: 'Essa rota já está no seu histórico.'
				});
			} else {
				toaster.error({ title: 'Erro ao salvar', description: 'Não foi possível salvar a rota.' });
			}
		} finally {
			saving = false;
		}
	}

	return {
		get originCoords() {
			return originCoords;
		},
		set originCoords(v: LatLng | null) {
			originCoords = v;
		},
		get destCoords() {
			return destCoords;
		},
		set destCoords(v: LatLng | null) {
			destCoords = v;
		},
		get originLabel() {
			return originLabel;
		},
		set originLabel(v: string) {
			originLabel = v;
		},
		get destLabel() {
			return destLabel;
		},
		set destLabel(v: string) {
			destLabel = v;
		},
		get mapRef() {
			return mapRef;
		},
		set mapRef(v: ReturnType<typeof Map> | undefined) {
			mapRef = v;
		},
		get weatherPoints() {
			return weatherPoints;
		},
		get planning() {
			return planning;
		},
		get weatherLoading() {
			return weatherLoading;
		},
		get recalculating() {
			return recalculating;
		},
		get alerts() {
			return alerts;
		},
		get score() {
			return score;
		},
		get saving() {
			return saving;
		},
		get routeSaved() {
			return routeSaved;
		},
		get canSearch() {
			return canSearch;
		},
		get hasRoute() {
			return hasRoute;
		},
		get stops() {
			return stops;
		},
		get lanes() {
			return lanes;
		},
		get routeCoords() {
			return routeCoords;
		},
		get approachRoute() {
			return approachRoute;
		},
		get exploreRouteId() {
			return exploreRouteId;
		},
		get editingRouteId() {
			return editingRouteId;
		},
		get weatherStale() {
			return weatherStale;
		},
		get approachEntry() {
			return approachEntry;
		},
		get downloadingTiles() {
			return downloadingTiles;
		},
		get tileProgress() {
			return tileProgress;
		},
		get tilesDownloaded() {
			return tilesDownloaded;
		},
		get routeOptions() {
			return routeOptions;
		},
		get selectedRouteIndex() {
			return selectedRouteIndex;
		},
		get weatherFailed() {
			return weatherFailed;
		},
		get optionScores() {
			return optionScores;
		},
		get optionCharacters() {
			return optionCharacters;
		},
		get routeTraits() {
			return routeTraits;
		},
		get preferenceChoseRoute() {
			return preferenceChoseRoute;
		},
		get departureAt() {
			return departureAt;
		},
		get departureOptions() {
			return departureOptions;
		},
		get suggestedDeparture() {
			return suggestedDeparture;
		},
		get rainWindows() {
			return rainWindows;
		},
		setDeparture,
		selectRouteOption,
		lockSelectedRoute,
		downloadOfflineTiles,
		restoreOfflinePack,
		handleSearch,
		addStop,
		removeStop,
		suggestFuelStops,
		clearCurrentRoute,
		handleSelectExploreRoute,
		handleSelectSavedRoute,
		handleSaveRoute
	};
}
