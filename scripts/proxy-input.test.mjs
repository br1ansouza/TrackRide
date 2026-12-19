import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';

const root = path.resolve(import.meta.dirname, '../frontend/src/lib');

async function load(relative) {
	const source = fs.readFileSync(path.join(root, relative), 'utf8');
	const { outputText } = ts.transpileModule(source, {
		compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
	});
	return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const { validLonLatList, parseLatLonPath } = await load('server/coords.ts');
const { TtlCache } = await load('utils/ttlCache.ts');
const { fetchWithRetry } = await load('utils/fetchRetry.ts');

test('route coordinates accept only bounded lon,lat pairs', () => {
	assert.equal(validLonLatList('-48.5,-27.5;-48.6,-27.6', 50), true);
	assert.equal(validLonLatList('-48.5,-27.5', 50), false);
	assert.equal(validLonLatList('-48.5,-27.5;-48.6,-27.6/../../table/v1/driving/0,0;1,1', 50), false);
	assert.equal(validLonLatList('-48.5,-27.5;-48.6,-27.6?overview=false', 50), false);
	assert.equal(validLonLatList('-48.5,-27.5;-48.6,-27.6,9', 50), false);
	assert.equal(validLonLatList('-48.5,-27.5;,', 50), false);
	assert.equal(validLonLatList('-48.5,-27.5;-48.6,-97.6', 50), false);
	assert.equal(validLonLatList(Array(51).fill('-48.5,-27.5').join(';'), 50), false);
	assert.equal(validLonLatList(null, 50), false);
});

test('a path refuses pairs with extra values and keeps the point limit', () => {
	assert.deepEqual(parseLatLonPath('-27.5,-48.5;-27.6,-48.6', 120), [
		[-27.5, -48.5],
		[-27.6, -48.6]
	]);
	assert.equal(parseLatLonPath('-27.5,-48.5,1,2,3;-27.6,-48.6', 120), null);
	assert.equal(parseLatLonPath('-27.5,-48.5;-27.6,-248.6', 120), null);
	assert.equal(parseLatLonPath(Array(500).fill('-27.5,-48.5').join(';'), 120).length, 120);
});

test('a full cache drops only its oldest entry', () => {
	const cache = new TtlCache(60_000, 3);
	for (const key of ['a', 'b', 'c', 'd']) cache.set(key, key);
	assert.equal(cache.get('a'), null);
	assert.deepEqual(
		['b', 'c', 'd'].map((key) => cache.get(key)),
		['b', 'c', 'd']
	);
});

test('a refused request is not repeated and a failing server is', async () => {
	const original = globalThis.fetch;
	const quiet = console.error;
	console.error = () => {};
	try {
		let calls = 0;
		globalThis.fetch = async () => {
			calls++;
			return new Response('', { status: 400 });
		};
		assert.equal(await fetchWithRetry('https://example.test', {}, { delayMs: 1 }), null);
		assert.equal(calls, 1);

		calls = 0;
		globalThis.fetch = async () => {
			calls++;
			return new Response('', { status: 503 });
		};
		assert.equal(await fetchWithRetry('https://example.test', {}, { delayMs: 1 }), null);
		assert.equal(calls, 3);
	} finally {
		globalThis.fetch = original;
		console.error = quiet;
	}
});
