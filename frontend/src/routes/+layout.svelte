<script lang="ts">
	import { Capacitor } from '@capacitor/core';
	import { onMount } from 'svelte';
	import { CircleCheck, Info, TriangleAlert, CircleAlert } from 'lucide-svelte';
	import { Toast } from '@skeletonlabs/skeleton-svelte';
	import { rideStatus } from '#lib/stores/rideStatus.svelte.js';
	import { toaster } from '#lib/stores/toaster.js';
	import { hideSystemBars } from '#lib/utils/systemBars.js';
	import ConnectionStatus from '#lib/components/ConnectionStatus.svelte';
	import '#lib/stores/theme.svelte.js';
	import favicon from '#lib/assets/favicon.png';
	import '../app.css';

	let { children } = $props();

	onMount(() => {
		hideSystemBars();
		if (import.meta.env.PROD && 'serviceWorker' in navigator && !Capacitor.isNativePlatform()) {
			void navigator.serviceWorker.register('/service-worker.js');
		}
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
{#if !rideStatus.active}<ConnectionStatus />{/if}

<Toast.Group {toaster} class={rideStatus.active ? 'hidden!' : undefined}>
	{#snippet children(toast)}
		{@const Icon =
			toast.type === 'error'
				? CircleAlert
				: toast.type === 'warning'
					? TriangleAlert
					: toast.type === 'success'
						? CircleCheck
						: Info}
		{@const tone =
			toast.type === 'error'
				? 'danger'
				: toast.type === 'warning'
					? 'alert'
					: toast.type === 'success'
						? 'safe'
						: 'route'}
		<Toast
			{toast}
			class="flex! max-w-[calc(100vw-2rem)]! items-center! gap-3! rounded-2xl! border border-surface-700 bg-surface-900! py-2! pr-1! pl-3! text-ink! shadow-lg"
		>
			<Icon size={21} class="shrink-0" style="color: var(--color-ride-{tone}-300)" />
			<div class="flex min-w-0 flex-1 flex-col wrap-anywhere">
				<Toast.Title class="text-sm font-semibold">{toast.title}</Toast.Title>
				{#if toast.description}
					<Toast.Description class="text-xs text-surface-300">
						{toast.description}
					</Toast.Description>
				{/if}
			</div>
			<Toast.CloseTrigger
				class="grid! size-10! shrink-0 place-items-center text-surface-300"
				aria-label="Fechar aviso"
			/>
		</Toast>
	{/snippet}
</Toast.Group>
