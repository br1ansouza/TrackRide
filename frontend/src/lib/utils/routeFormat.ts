export function formatTime(minutes: number): string {
	if (minutes < 60) return `${minutes} min`;
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

export function formatArrival(minutes: number): string {
	if (minutes === 0) return 'Agora';
	const arrival = new Date(Date.now() + minutes * 60000);
	return `~${arrival.getHours().toString().padStart(2, '0')}:${arrival.getMinutes().toString().padStart(2, '0')}`;
}

export function formatClock(at: number): string {
	const date = new Date(at);
	return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
}

export function formatDayClock(at: number, now: number = Date.now()): string {
	const sameDay = new Date(at).toDateString() === new Date(now).toDateString();
	return sameDay ? `hoje ${formatClock(at)}` : `amanhã ${formatClock(at)}`;
}
