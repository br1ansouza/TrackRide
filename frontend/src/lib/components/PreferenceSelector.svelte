<script lang="ts">
	import { Leaf, Bike, Zap } from 'lucide-svelte';
	import { updateProfile, type AuthUser } from '#lib/services/auth.js';
	import { toaster } from '#lib/stores/toaster.js';
	import { vibrate } from '#lib/utils/haptics.js';

	interface Props {
		user: AuthUser;
		onUserUpdate: (user: AuthUser) => void;
	}

	let { user, onUserUpdate }: Props = $props();

	let pending = $state<AuthUser['riding_preference'] | null>(null);
	let interacted = $state(false);

	const PREFERENCES = [
		{
			value: 'calm',
			label: 'Tranquilo',
			description: 'Prefere rotas calmas e seguras',
			icon: Leaf,
			color: '--color-ride-safe-300'
		},
		{
			value: 'mixed',
			label: 'Misto',
			description: 'Equilíbrio entre conforto e aventura',
			icon: Bike,
			color: '--color-ride-route-300'
		},
		{
			value: 'sport',
			label: 'Esportivo',
			description: 'Busca emoção e desafio',
			icon: Zap,
			color: '--color-ride-danger-300'
		}
	] as const;

	const selected = $derived(
		PREFERENCES.find((p) => p.value === (pending ?? user.riding_preference)) ?? PREFERENCES[1]
	);

	async function select(value: AuthUser['riding_preference']) {
		if (pending || value === user.riding_preference) return;
		vibrate();
		interacted = true;
		pending = value;
		try {
			onUserUpdate(await updateProfile({ riding_preference: value }));
		} catch {
			toaster.error({ title: 'Erro', description: 'Não foi possível atualizar a preferência.' });
		} finally {
			pending = null;
		}
	}
</script>

<div class="flex flex-col gap-2">
	<span class="text-xs font-medium text-surface-400">Preferência de pilotagem</span>
	<div class="flex flex-col gap-2 rounded-xl bg-surface-700 p-2">
		<div
			class="modes"
			role="group"
			aria-label="Preferência de pilotagem"
			class:interacted
			aria-busy={!!pending}
			style:--accent={'var(' + selected.color + ')'}
			style:--slot={PREFERENCES.indexOf(selected)}
		>
			<span class="slider" aria-hidden="true">
				{#if interacted}
					{#key selected.value}<span class="sheen"></span>{/key}
				{/if}
			</span>
			{#each PREFERENCES as pref}
				{@const Icon = pref.icon}
				{@const active = selected.value === pref.value}
				<button
					type="button"
					onclick={() => select(pref.value)}
					aria-pressed={active}
					aria-disabled={!!pending}
					data-mode={pref.value}
				>
					<span class="glyph" aria-hidden="true"><Icon size={22} strokeWidth={2.2} /></span>
					{pref.label}
				</button>
			{/each}
		</div>
		{#key selected.value}
			<p class="pb-1 text-center text-xs text-surface-400" class:changed={interacted}>
				{selected.description}
			</p>
		{/key}
	</div>
</div>

<style>
	.modes {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		position: relative;
		padding: 4px;
		border-radius: 14px;
		background: var(--color-surface-800);
		overflow: hidden;
	}
	.slider {
		position: absolute;
		inset: 4px auto 4px 4px;
		width: calc((100% - 8px) / 3);
		transform: translateX(calc(var(--slot) * 100%));
		transition:
			transform 460ms cubic-bezier(0.22, 1.25, 0.32, 1),
			color 280ms;
		color: var(--accent);
		border-radius: 11px;
		box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 45%, transparent);
		background: radial-gradient(
			ellipse at 50% 100%,
			color-mix(in srgb, currentColor 28%, transparent),
			color-mix(in srgb, currentColor 10%, transparent)
		);
		overflow: hidden;
		pointer-events: none;
	}
	.slider::after {
		content: '';
		position: absolute;
		inset: auto 32% 0;
		height: 2px;
		background: currentColor;
		box-shadow: 0 0 10px 1px currentColor;
		border-radius: 2px;
	}
	.sheen {
		position: absolute;
		inset: 0;
		background: linear-gradient(
			115deg,
			transparent 28%,
			color-mix(in srgb, currentColor 35%, transparent) 49%,
			transparent 70%
		);
		animation: sweep 580ms ease-out both;
	}
	button {
		position: relative;
		display: grid;
		justify-items: center;
		gap: 5px;
		padding: 10px 0;
		color: var(--color-surface-400);
		font-size: 12px;
		font-weight: 600;
		transition: color 180ms;
	}
	button[aria-pressed='true'] {
		color: var(--color-ink);
	}
	[aria-pressed='true'] .glyph {
		color: var(--accent);
	}
	.interacted [aria-pressed='true'] .glyph {
		animation: ride 580ms ease-out both;
	}
	.interacted [aria-pressed='true'][data-mode='calm'] .glyph {
		animation-name: drift;
	}
	.interacted [aria-pressed='true'][data-mode='sport'] .glyph {
		animation-name: spark;
	}
	.changed {
		animation: caption 300ms ease-out both;
	}

	@keyframes sweep {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(100%);
		}
	}
	@keyframes ride {
		0% {
			transform: translateX(-9px) rotate(-12deg);
		}
		45% {
			transform: translate(3px, -3px) rotate(-16deg) scale(1.18);
		}
		75% {
			transform: translateY(1px) rotate(5deg);
		}
	}
	@keyframes drift {
		0% {
			transform: translate(-5px, 3px) rotate(-36deg);
		}
		45% {
			transform: translate(3px, -4px) rotate(18deg) scale(1.16);
		}
		75% {
			transform: rotate(-7deg);
		}
	}
	@keyframes spark {
		0% {
			transform: translate(6px, -6px) scale(0.65);
		}
		40% {
			transform: translate(-1px, 1px) scale(1.35);
			filter: drop-shadow(0 0 6px currentColor);
		}
		60% {
			transform: scale(0.92);
		}
		80% {
			transform: scale(1.12);
		}
	}
	@keyframes caption {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
	}
	@keyframes illuminate {
		45% {
			filter: drop-shadow(0 0 5px currentColor);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.slider {
			transition:
				transform 200ms ease-out,
				color 180ms;
		}
		.interacted [aria-pressed='true'][data-mode] .glyph {
			animation: illuminate 460ms ease-out;
		}
		.changed {
			animation: none;
		}
		.sheen {
			animation-duration: 430ms;
		}
	}
</style>
