import { test, expect } from '@playwright/test';
import { NavigationMotion, type NavigationFix } from '../src/lib/utils/navigationMotion';

function initialFix(): NavigationFix {
	return { position: [0, 0], path: [[0, 0]], timestamp: 0, speedKmh: 36, bearing: 355 };
}

test('the rider passes the bend and turns through north without cutting the corner', () => {
	const fix = initialFix();
	const motion = new NavigationMotion(fix);
	fix.path.push([0.0001, 0], [0.0001, 0.0001]);
	motion.update({ ...fix, position: fix.path[2], timestamp: 1000, bearing: 5 }, 1000);
	motion.advance(1400);
	expect(motion.frame.position[0]).toBeGreaterThan(0);
	expect(motion.frame.position[1]).toBe(0);
	expect(motion.frame.bearing).toBeGreaterThan(355);
	motion.advance(1800);
	expect(motion.frame.passed).toBe(2);
	expect(motion.frame.position[0]).toBe(0.0001);
	expect(motion.frame.position[1]).toBeGreaterThan(0);
	expect(motion.frame.bearing).toBeLessThan(5);
});

test('early fixes continue the painted line, missing fixes stop at the last observation', () => {
	const fix = initialFix();
	const motion = new NavigationMotion(fix);
	fix.path.push([0.0001, 0]);
	motion.update({ ...fix, position: fix.path[1], timestamp: 1000 }, 1000);
	motion.advance(1600);
	const before = motion.frame.position;
	fix.path.push([0.0002, 0]);
	motion.update({ ...fix, position: fix.path[2], timestamp: 1600 }, 1600);
	motion.advance(1600);
	expect(motion.frame.position).toEqual(before);
	let last = before[0];
	for (let t = 1616; t <= 2400; t += 16) {
		expect(motion.advance(t)).toBe(true);
		expect(motion.frame.position[0]).toBeGreaterThan(last);
		last = motion.frame.position[0];
	}
	expect(motion.advance(5000)).toBe(false);
	expect(motion.frame.position).toEqual(fix.path[2]);
	expect(motion.frame.passed).toBe(3);
	expect(motion.advance(60000)).toBe(false);
	expect(motion.frame.position).toEqual(fix.path[2]);
});
