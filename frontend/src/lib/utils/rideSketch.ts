const MAX_POINTS = 260;

export interface RideSketch {
	path: string;
	start: [number, number];
	end: [number, number];
}

export function buildRideSketch(
	flatLonLat: number[],
	width: number,
	height: number,
	padding: number
): RideSketch | null {
	const total = Math.floor(flatLonLat.length / 2);
	if (total < 2) return null;
	const step = Math.max(1, Math.ceil(total / MAX_POINTS));
	const lonLat: [number, number][] = [];
	for (let index = 0; index < total; index += step) {
		lonLat.push([flatLonLat[index * 2], flatLonLat[index * 2 + 1]]);
	}
	lonLat.push([flatLonLat[total * 2 - 2], flatLonLat[total * 2 - 1]]);

	const lonScale = Math.cos((lonLat[0][1] * Math.PI) / 180);
	const xs = lonLat.map(([lon]) => lon * lonScale);
	const ys = lonLat.map(([, lat]) => lat);
	const minX = Math.min(...xs);
	const maxY = Math.max(...ys);
	const spanX = Math.max(...xs) - minX || 1e-6;
	const spanY = maxY - Math.min(...ys) || 1e-6;
	const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanY);
	const offsetX = (width - spanX * scale) / 2;
	const offsetY = (height - spanY * scale) / 2;
	const points = xs.map((x, index): [number, number] => [
		Math.round((offsetX + (x - minX) * scale) * 10) / 10,
		Math.round((offsetY + (maxY - ys[index]) * scale) * 10) / 10
	]);
	return {
		path: points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x},${y}`).join(' '),
		start: points[0],
		end: points[points.length - 1]
	};
}
