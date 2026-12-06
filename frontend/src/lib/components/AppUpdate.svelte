<script lang="ts">
	import { RefreshCw, Download, CircleCheck, CircleAlert } from 'lucide-svelte';
	import { APK_DOWNLOAD_URL } from '#lib/config/appUpdate.js';
	import { checkForUpdate, type UpdateCheck } from '#lib/services/appUpdate.js';
	import { installedBuild, installedVersionName } from '#lib/utils/platform.js';
	import { vibrate } from '#lib/utils/haptics.js';

	let checking = $state(false);
	let result = $state<UpdateCheck | null>(null);

	async function check() {
		if (checking) return;
		vibrate();
		checking = true;
		result = await checkForUpdate();
		checking = false;
	}
</script>

<div class="profile-actions">
	<button type="button" onclick={check} disabled={checking} class="profile-action">
		<span class="profile-action-icon">
			<RefreshCw size={18} class={checking ? 'animate-spin' : ''} />
		</span>
		<span class="profile-action-copy">
			<strong>{checking ? 'Procurando…' : 'Procurar atualização'}</strong>
			<small>Versão instalada: {installedVersionName ?? installedBuild}</small>
		</span>
	</button>
	<div aria-live="polite">
		{#if result?.status === 'available'}
			<a class="profile-action" href={APK_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer">
				<span class="profile-action-icon app-update-ready"><Download size={18} /></span>
				<span class="profile-action-copy">
					<strong>Baixar versão {result.release.versionName}</strong>
					<small>Abra o arquivo baixado para instalar por cima do app</small>
				</span>
			</a>
		{:else if result?.status === 'current'}
			<p class="app-update-note">
				<CircleCheck size={16} style="color: var(--color-ride-safe-300);" />
				Você já está na versão mais recente.
			</p>
		{:else if result?.status === 'unavailable'}
			<p class="app-update-note">
				<CircleAlert size={16} style="color: var(--color-ride-alert-300);" />
				Não foi possível verificar agora. Confira a conexão e tente de novo.
			</p>
		{/if}
	</div>
</div>

<style>
	.app-update-ready {
		background: var(--color-ride-safe-500);
		color: #fff;
	}
	.app-update-note {
		display: flex;
		align-items: center;
		gap: 8px;
		border-top: 1px solid color-mix(in oklch, var(--color-surface-50) 7%, transparent);
		padding: 12px 14px;
		color: var(--color-surface-300);
		font-size: 12px;
	}
	a.profile-action {
		border-top: 1px solid color-mix(in oklch, var(--color-surface-50) 7%, transparent);
		text-decoration: none;
	}
</style>
