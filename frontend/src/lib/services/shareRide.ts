import { Capacitor, registerPlugin } from '@capacitor/core';
import type { RideStats } from './rideStats';
import type { CreateRouteParams } from './routes';
import { buildRideSketch } from '#lib/utils/rideSketch.js';
import { formatTime } from '#lib/utils/routeFormat.js';

const native = registerPlugin<{ send(options: { image: string }): Promise<void> }>('RideImage');

export function rideImage(
	ride: CreateRouteParams,
	stats: RideStats,
	title: string,
	tolls: number | null,
	showTrack: boolean,
	showMax: boolean
) {
	const canvas = document.createElement('canvas');
	canvas.width = 1080;
	canvas.height = showTrack ? 1350 : 980;
	const c = canvas.getContext('2d')!;
	const bg = c.createLinearGradient(0, 0, 900, 1300);
	bg.addColorStop(0, '#142e4c');
	bg.addColorStop(0.55, '#0d192a');
	bg.addColorStop(1, '#09121e');
	c.fillStyle = bg;
	c.fillRect(0, 0, canvas.width, canvas.height);
	const label = (
		text: string,
		x: number,
		y: number,
		size: number,
		color = '#f4f9ff',
		weight = 600,
		max = 930
	) => {
		c.fillStyle = color;
		c.font = weight + ' ' + size + 'px sans-serif';
		c.fillText(text, x, y, max);
	};
	const accent = '#57d9ec',
		muted = '#a7bad0';
	label('TRACKRIDE', 72, 100, 40, accent, 800);
	label(new Date(stats.startedAt).toLocaleDateString('pt-BR'), 792, 100, 34, muted);
	const sketch = showTrack && ride.path_coords && buildRideSketch(ride.path_coords, 936, 420, 40);
	let y = 284;
	if (sketch) {
		let clipped = title;
		c.font = '700 57px sans-serif';
		while (c.measureText(clipped).width > 916) clipped = clipped.slice(0, -1);
		label(clipped === title ? title : clipped + '…', 72, 208, 57, '#fff', 700);
		c.save();
		c.translate(72, 260);
		c.fillStyle = '#11243a';
		c.beginPath();
		c.roundRect(0, 0, 936, 420, 36);
		c.fill();
		c.lineWidth = 1;
		c.strokeStyle = '#203752';
		for (let i = 48; i < 936; i += 48) {
			c.beginPath();
			c.moveTo(i, 12);
			c.lineTo(i, 408);
			c.stroke();
		}
		for (let i = 48; i < 420; i += 48) {
			c.beginPath();
			c.moveTo(12, i);
			c.lineTo(924, i);
			c.stroke();
		}
		c.lineJoin = 'round';
		c.strokeStyle = accent;
		c.lineWidth = 10;
		c.stroke(new Path2D(sketch.path));
		for (const point of [sketch.start, sketch.end]) {
			c.beginPath();
			c.arc(...point, 15, 0, Math.PI * 2);
			c.fillStyle = point === sketch.start ? '#ffe2a0' : '#fff';
			c.fill();
			c.lineWidth = 5;
			c.stroke();
		}
		c.restore();
		y = 796;
	} else {
		label('Minha pilotagem', 72, 214, 68);
		y = 380;
	}
	const metric = (x: number, top: number, value: string, caption: string) => {
		label(value, x, top, 68, '#fff', 700, 438);
		label(caption, x, top + 54, 33, muted, 500);
	};
	metric(72, y, (ride.distance_km ?? 0).toLocaleString('pt-BR') + ' km', 'Distância');
	metric(552, y, formatTime(ride.duration_minutes ?? 0), 'Duração');
	metric(72, y + 166, stats.averageMovingKmh + ' km/h', 'Média em movimento');
	if (showMax) metric(552, y + 166, stats.maxSpeedKmh + ' km/h', 'Velocidade máxima');
	else metric(552, y + 166, formatTime(stats.movingMinutes), 'Em movimento');
	c.fillStyle = '#2b4058';
	c.fillRect(72, y + 300, 936, 2);
	label(
		stats.stops.length +
			' parada' +
			(stats.stops.length === 1 ? '' : 's') +
			'   ·   ' +
			formatTime(stats.stoppedMinutes) +
			' parado',
		72,
		y + 390,
		40,
		accent
	);
	if (tolls)
		label(
			tolls +
				' pedágio' +
				(tolls === 1 ? '' : 's') +
				' identificado' +
				(tolls === 1 ? '' : 's') +
				'  ·  © OpenStreetMap',
			72,
			y + 460,
			30,
			muted,
			500
		);
	return canvas.toDataURL('image/png');
}

export async function sendRideImage(image: string) {
	if (Capacitor.getPlatform() === 'android') {
		await native.send({ image: image.split(',')[1] });
		return;
	}
	const binary = atob(image.split(',')[1]);
	const file = new File([Uint8Array.from(binary, (ch) => ch.charCodeAt(0))], 'TrackRide.png', {
		type: 'image/png'
	});
	if (navigator.canShare?.({ files: [file] })) {
		await navigator.share({ files: [file] });
		return;
	}
	const link = document.createElement('a');
	link.download = file.name;
	link.href = image;
	link.click();
}
