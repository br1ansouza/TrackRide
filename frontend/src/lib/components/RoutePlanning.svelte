<script lang="ts">
	import { ArrowRight } from 'lucide-svelte';

	let {
		planning,
		origin,
		destination
	}: {
		planning: boolean;
		origin: string;
		destination: string;
	} = $props();

	const id = $props.id();
	const road =
		'M45 183 C70 145 153 184 149 155 S70 137 103 114 S211 147 219 120 S179 98 209 88 S264 119 302 86';
</script>

<div class="planner" role="status" aria-atomic="true">
	<svg viewBox="0 0 360 216" aria-hidden="true">
		<defs>
			<linearGradient id="{id}-sky" x2="0" y2="1">
				<stop stop-color="#102442" />
				<stop offset=".48" stop-color="#426ba3" />
				<stop offset="1" stop-color="#ffac78" />
			</linearGradient>
			<radialGradient id="{id}-light">
				<stop stop-color="#ffcf77" stop-opacity=".85" />
				<stop offset="1" stop-color="#ffb567" stop-opacity="0" />
			</radialGradient>
			<linearGradient id="{id}-trail">
				<stop stop-color="#54f0c2" />
				<stop offset=".65" stop-color="#50d8ff" />
				<stop offset="1" stop-color="#629fff" />
			</linearGradient>
			<path id="{id}-pine" d="M0 0l-4 9h2l-5 9h3l-6 11h8v5h4v-5h8L4 18h3L2 9h2Z" />
		</defs>

		<path fill="url(#{id}-sky)" d="M0 0h360v113H0Z" />
		<circle cx="246" cy="63" r="80" fill="url(#{id}-light)" />
		<circle cx="246" cy="63" r="26" fill="#ffdb8a" />
		<g class="clouds" fill="#fff2d7">
			<path opacity=".8" d="M17 44q1-7 12-7c4-15 25-15 30-2q13-2 16 9Z" />
			<path opacity=".44" d="M93 30q4-6 13-5q10-17 23 0q11-2 15 5Z" />
			<path opacity=".66" d="M241 58q3-5 15-5q7-12 20-4q18-24 34 0q15-2 22 9Z" />
		</g>
		<path
			fill="#535d85"
			d="M0 88L48 54l29 15 23-4 43-30 23 20 14 1 38 29 48-19 14 4 37-20 43 14v62H0Z"
		/>
		<path fill="#bbbacb" d="M111 57l32-22 23 20-17-7-3 6-6-8-9 9 2-6Z" />
		<path fill="#314e71" d="M0 61l45 19 25-8 53 19 31-14 31 2 27-13 47 15 30-7 27 5 44-21v76H0Z" />
		<path fill="#1d4157" d="M0 81Q58 113 129 98T232 85Q305 96 360 67V216H0Z" />
		<path fill="#153547" d="M0 90q86 57 211 12q74-25 149-10v124H0Z" />
		<path fill="#10283b" d="M0 156Q45 127 92 135T203 126T360 95V216H0Z" />
		<g fill="none" stroke="#86c4cf" stroke-width=".8" opacity=".16">
			{#each [0, 8, 16, 24, 32, 40] as dy}
				<path d="M-5 138Q65 110 112 136T224 135T371 121" transform="translate(0 {dy})" />
			{/each}
		</g>
		<g fill="#0a2031">
			{#each [[8, 86, 1.6], [25, 103, 1], [50, 112, 0.8], [69, 110, 0.55], [323, 82, 0.7], [344, 69, 1.5], [355, 77, 1.3]] as [x, y, scale]}
				<use href="#{id}-pine" transform="translate({x} {y}) scale({scale})" />
			{/each}
		</g>

		<g fill="none" stroke-linecap="round">
			<path d={road} stroke="#07172a" stroke-width="11" />
			<path d={road} stroke="#466080" stroke-width="4" />
			<path d={road} stroke="#99b6ce" stroke-width="1.4" stroke-dasharray="4 6" />
			<path d={road} stroke="url(#{id}-trail)" stroke-width="4" pathLength="1" class="trace" />
		</g>
		<circle cx="45" cy="183" r="7" fill="#122637" stroke="#54efc2" stroke-width="3" />
		<g transform="translate(302 86)">
			<path
				d="M0 0C-4-5-11-11-11-18a11 11 0 0 1 22 0C11-11 4-5 0 0"
				fill="#57a1f9"
				stroke="#e7f3ff"
				stroke-width="2"
			/>
			<circle cy="-18" r="4" fill="#102442" />
		</g>
		<g>
			<animateMotion
				path={road}
				dur="1.85s"
				keyPoints="0;1;1"
				keyTimes="0;0.84;1"
				calcMode="linear"
				repeatCount="indefinite"
			/>
			<circle r="13" fill="#77f3ff" opacity=".2" />
			<circle r="7" fill="#91eeff" opacity=".55" />
			<circle r="4" fill="white" />
		</g>
		<path fill="#091d2c" d="M0 177q33 45 148 16t212-50v73H0Z" />
		<g fill="#091d2c">
			{#each [[8, 128, 2], [27, 152, 1.5], [271, 152, 0.9], [293, 141, 1.1], [322, 99, 2.2], [345, 107, 1.65], [360, 80, 2.5]] as [x, y, scale]}
				<use href="#{id}-pine" transform="translate({x} {y}) scale({scale})" />
			{/each}
		</g>
	</svg>

	<div class="copy">
		<p class="text-base font-semibold text-ink">
			{planning ? 'Traçando sua rota…' : 'Consultando o clima…'}
		</p>
		{#if origin && destination}
			<div class="places text-xs text-surface-300">
				<span class="truncate">{origin.split(',')[0]}</span>
				<ArrowRight size={15} class="shrink-0 text-ride-route-300" />
				<span class="truncate">{destination.split(',')[0]}</span>
			</div>
		{/if}
	</div>
</div>

<style>
	.planner {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1.25rem;
		padding: 1.5rem 0 clamp(3rem, 14dvh, 8rem);
	}
	svg {
		width: min(100%, 24rem);
		border-radius: 1.25rem;
	}
	.copy {
		text-align: center;
		max-width: 100%;
	}
	.places {
		margin-top: 0.375rem;
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 0.625rem;
	}
	.trace {
		stroke-dasharray: 1;
		animation: draw 1.85s linear infinite;
	}
	.clouds {
		animation: drift 5s ease-in-out infinite alternate;
	}
	@keyframes draw {
		0% {
			stroke-dashoffset: 1;
		}
		84%,
		100% {
			stroke-dashoffset: 0;
		}
		92% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes drift {
		from {
			transform: translateX(-12px);
		}
		to {
			transform: translateX(15px);
		}
	}
	@media (max-height: 470px) and (orientation: landscape) {
		.planner {
			flex-direction: row;
			padding: 0 0 3rem;
		}
		svg {
			width: min(45%, 46dvh);
		}
		.copy {
			min-width: 0;
		}
	}
</style>
