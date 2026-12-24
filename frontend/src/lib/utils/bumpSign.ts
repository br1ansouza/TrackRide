import { cssVar } from './color';

// The same silhouette must be legible on a 19 px map marker and the ride badge.
export function drawBumpSign(context: CanvasRenderingContext2D, scope: Element) {
	const yellow = cssVar('--color-ride-alert-500', scope);
	const ink = cssVar('--color-surface-950', scope);
	context.save();
	context.scale(context.canvas.width / 64, context.canvas.height / 64);
	context.translate(32, 32);
	context.rotate(Math.PI / 4);
	context.beginPath();
	context.roundRect(-21, -21, 42, 42, 4);
	context.fillStyle = yellow;
	context.fill();
	context.strokeStyle = ink;
	context.lineWidth = 4;
	context.stroke();
	context.strokeStyle = yellow;
	context.lineWidth = 2;
	context.beginPath();
	context.roundRect(-24, -24, 48, 48, 7);
	context.stroke();
	context.rotate(-Math.PI / 4);
	context.fillStyle = ink;
	context.beginPath();
	context.moveTo(-17, 3);
	context.lineTo(-13, 3);
	context.bezierCurveTo(-10, 3, -9, -8, 0, -8);
	context.bezierCurveTo(9, -8, 10, 3, 13, 3);
	context.lineTo(17, 3);
	context.lineTo(17, 7);
	context.lineTo(-17, 7);
	context.closePath();
	context.fill();
	context.restore();
}

export function bumpBadge(element: HTMLCanvasElement) {
	const context = element.getContext('2d');
	if (context) drawBumpSign(context, element);
}
