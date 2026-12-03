export const transitions = {
	panel: { y: 30, duration: 200 },
	popup: { y: 20, duration: 200 },
	card: { y: 10, duration: 200 },
	quick: { duration: 150 },
	button: { duration: 200, start: 0.8 },
	screen: { y: 40, duration: 300 },
	reveal: { y: 16, duration: 300 }
} as const;

export const RIDE_REPLAY_MS = 2600;
export const REVEAL_STAGGER_MS = 90;
