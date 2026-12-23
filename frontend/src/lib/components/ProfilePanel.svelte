<script lang="ts">
	import { Bell, BellOff, History, LogOut, ChevronRight } from 'lucide-svelte';
	import type { AuthUser } from '#lib/services/auth.js';
	import PreferenceSelector from '#lib/components/PreferenceSelector.svelte';
	import FuelRangeEditor from '#lib/components/FuelRangeEditor.svelte';
	import OfflineMapToggle from '#lib/components/OfflineMapToggle.svelte';
	import ThemeSelector from '#lib/components/ThemeSelector.svelte';
	import AppUpdate from '#lib/components/AppUpdate.svelte';
	import { useSettings } from '#lib/stores/settings.svelte.js';
	import { installedBuild } from '#lib/utils/platform.js';
	import { vibrate } from '#lib/utils/haptics.js';
	import backgroundImg from '#lib/assets/background-trackride.webp';
	import '#lib/styles/profile-mobile.css';
	import '#lib/styles/profile-mobile-controls.css';

	interface Props {
		user: AuthUser;
		onLogout: () => void;
		onUserUpdate: (user: AuthUser) => void;
		onViewAllRoutes?: () => void;
		compact?: boolean;
	}

	let { user, onLogout, onUserUpdate, onViewAllRoutes, compact = false }: Props = $props();
	const settings = useSettings();
</script>

{#snippet rideAlerts()}
	<div class="profile-actions">
		<button
			type="button"
			class="profile-action"
			role="switch"
			aria-label="Alertas durante o percurso"
			aria-checked={settings.rideAlerts}
			onclick={() => {
				vibrate();
				settings.setRideAlerts(!settings.rideAlerts);
			}}
		>
			<span class="profile-action-icon">
				{#if settings.rideAlerts}<Bell size={18} />{:else}<BellOff size={18} />{/if}
			</span>
			<span class="profile-action-copy">
				<strong>Alertas durante o percurso</strong>
				<small>Chuva e sinalização à frente</small>
			</span>
			<span
				class="h-6 w-11 shrink-0 rounded-full bg-surface-600 p-0.5 transition-colors"
				style:background-color={settings.rideAlerts ? 'var(--color-ride-safe-500)' : undefined}
			>
				<span
					class="block size-5 rounded-full bg-white shadow transition-transform"
					class:translate-x-5={settings.rideAlerts}
				></span>
			</span>
		</button>
	</div>
{/snippet}

<div class={compact ? 'relative' : 'profile-page'}>
	{#if !compact}
		<div
			class="profile-art"
			style="background-image: url({backgroundImg});"
			aria-hidden="true"
		></div>
		<div class="profile-shade" aria-hidden="true"></div>
	{/if}
	<div class={compact ? 'relative flex flex-col gap-4' : 'profile-scroll'}>
		{#if !compact}
			<header class="profile-header">
				<div class="profile-identity">
					<div class="profile-avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</div>
					<div>
						<h2>{user.name}</h2>
						<p>{user.email}</p>
					</div>
				</div>
			</header>
		{/if}

		{#if compact}
			<div class="contents">
				<PreferenceSelector {user} {onUserUpdate} />
				<FuelRangeEditor {user} {onUserUpdate} />
				<OfflineMapToggle />
				<ThemeSelector />
				{@render rideAlerts()}
			</div>
		{:else}
			<section class="profile-section">
				<div class="profile-section-heading">
					<h3>Sua pilotagem</h3>
					<p>Ajuste como o TrackRide planeja suas viagens</p>
				</div>
				<div class="profile-settings">
					<PreferenceSelector {user} {onUserUpdate} />
					<FuelRangeEditor {user} {onUserUpdate} />
					<OfflineMapToggle />
				</div>
				{@render rideAlerts()}
			</section>
			<section class="profile-section">
				<div class="profile-section-heading">
					<h3>Aparência</h3>
					<p>Use o tema claro para enxergar melhor durante o dia</p>
				</div>
				<div class="profile-settings profile-appearance">
					<ThemeSelector />
				</div>
			</section>
		{/if}

		{#if compact}<hr class="border-surface-700" />{/if}

		{#if compact}
			<button
				type="button"
				onclick={onViewAllRoutes}
				class="flex items-center justify-between rounded-lg bg-surface-700 p-3"
			>
				<span class="text-sm text-ink">Histórico de viagens</span>
				<ChevronRight size={16} class="text-surface-500" />
			</button>
			<div class="profile-legal-links">
				<a href="/privacidade">Política de Privacidade</a>
				<a href="/termos">Termos de Uso</a>
			</div>
			<a class="profile-delete-text" href="/excluir-conta">Excluir conta</a>
			<div class="pt-2">
				<button
					type="button"
					onclick={() => {
						vibrate();
						onLogout();
					}}
					class="flex w-full items-center justify-center gap-2 rounded-lg py-3 text-sm font-medium"
					style="color: var(--color-ride-danger-300);"
				>
					<LogOut size={16} />
					Sair da conta
				</button>
			</div>
		{:else}
			{#if installedBuild !== null}
				<section class="profile-section">
					<div class="profile-section-heading">
						<h3>Sobre o app</h3>
						<p>Baixe a versão mais nova sem sair do TrackRide</p>
					</div>
					<AppUpdate />
				</section>
			{/if}
			<section class="profile-section">
				<div class="profile-section-heading">
					<h3>Conta</h3>
				</div>
				<div class="profile-actions">
					<button type="button" onclick={onViewAllRoutes} class="profile-action">
						<span class="profile-action-icon"><History size={18} /></span>
						<span class="profile-action-copy">
							<strong>Histórico de viagens</strong><small>Reveja suas rotas salvas</small>
						</span>
						<ChevronRight size={17} class="text-surface-500" />
					</button>
					<button
						type="button"
						onclick={() => {
							vibrate();
							onLogout();
						}}
						class="profile-action profile-logout"
					>
						<span class="profile-action-icon"><LogOut size={18} /></span>
						<span class="profile-action-copy">
							<strong>Sair da conta</strong><small>Encerrar sessão neste dispositivo</small>
						</span>
					</button>
				</div>
				<div class="profile-legal-links">
					<a href="/privacidade">Política de Privacidade</a>
					<a href="/termos">Termos de Uso</a>
				</div>
				<a class="profile-delete-text" href="/excluir-conta">Excluir conta</a>
			</section>
		{/if}
	</div>
</div>
