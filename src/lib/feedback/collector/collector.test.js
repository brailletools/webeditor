import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { EVENTS } from '../telemetry.js';

const source = readFileSync(resolve('src/lib/feedback/collector/Code.js'), 'utf8');
// Run the Apps Script file with its Google services missing; only the pure functions are used.
const context = vm.createContext({});
vm.runInContext(source.replace(/^const /gm, 'var '), context);
/** @type {any} */
const script = context;

const ID = '123e4567-e89b-42d3-a456-426614174000';
const NOW = new Date('2026-12-04T10:00:00Z');
const body = (/** @type {any} */ over = {}) =>
	JSON.stringify({ v: 1, id: ID, visit: 2, events: [], ...over });

describe('collector allowlist', () => {
	it('matches the page, event by event and field by field', () => {
		expect(JSON.parse(JSON.stringify(script.ALLOWED))).toEqual(EVENTS);
	});
});

describe('rowsFromBody', () => {
	it('makes one row per valid event, with a column for every field', () => {
		const rows = script.rowsFromBody(
			body({ events: [{ event: 'export', fields: { export_format: 'tex', grade: '2' } }] }),
			NOW
		);
		expect(rows).toHaveLength(1);
		const names = script.header();
		expect(rows[0]).toHaveLength(names.length);
		const row = Object.fromEntries(
			names.map((/** @type {string} */ h, /** @type {number} */ i) => [h, rows[0][i]])
		);
		expect(row).toMatchObject({
			received: '2026-12-04T10:00:00.000Z',
			id: ID,
			visit: '2',
			event: 'export',
			export_format: 'tex',
			grade: '2',
			tilt_bucket: ''
		});
	});

	it('keeps a document id only if it is a uuid', () => {
		const doc = '223e4567-e89b-42d3-a456-426614174111';
		const rows = script.rowsFromBody(
			body({
				events: [
					{ event: 'export', fields: { doc_id: doc, grade: '1' } },
					{ event: 'export', fields: { doc_id: 'my-thesis.brf', grade: '1' } }
				]
			}),
			NOW
		);
		const column = script.header().indexOf('doc_id');
		expect(rows[0][column]).toBe(doc);
		expect(rows[1][column]).toBe('');
	});

	it('follows the columns of an older sheet, so new fields never shift old ones', () => {
		const old = script.header().filter((/** @type {string} */ h) => h !== 'doc_id');
		const columns = old.concat(['doc_id']);
		const doc = '223e4567-e89b-42d3-a456-426614174111';
		const rows = script.rowsFromBody(
			body({
				events: [{ event: 'export', fields: { doc_id: doc, export_format: 'tex', grade: '2' } }]
			}),
			NOW,
			columns
		);
		expect(rows[0][columns.indexOf('doc_id')]).toBe(doc);
		expect(rows[0][columns.indexOf('export_format')]).toBe('tex');
		expect(rows[0]).toHaveLength(columns.length);
	});

	it('joins list fields in sorted order', () => {
		const rows = script.rowsFromBody(
			body({
				events: [{ event: 'ocr', fields: { toggles_used: ['rotated', 'flipped_side', 'rotated'] } }]
			}),
			NOW
		);
		expect(rows[0][script.header().indexOf('toggles_used')]).toBe('flipped_side|rotated');
	});

	it('drops unknown events, unknown fields, and values off the list', () => {
		const rows = script.rowsFromBody(
			body({
				events: [
					{ event: 'secret', fields: { grade: '1' } },
					{ event: '__proto__', fields: { grade: '1' } },
					{ event: 'export', fields: { export_format: 'tex', grade: '2', filename: 'a.brf' } },
					{ event: 'export', fields: { export_format: 'free text here' } },
					{ event: 'ocr', fields: { toggles_used: ['rotated', 'x'] } }
				]
			}),
			NOW
		);
		expect(rows).toHaveLength(1);
		expect(rows[0].join(',')).not.toContain('a.brf');
	});

	it('rejects bad ids, versions, visits, shapes and oversized bodies', () => {
		const ok = [{ event: 'export', fields: { grade: '1' } }];
		expect(script.rowsFromBody(body({ id: 'not-a-uuid', events: ok }), NOW)).toEqual([]);
		expect(script.rowsFromBody(body({ v: 2, events: ok }), NOW)).toEqual([]);
		expect(script.rowsFromBody(body({ visit: -1, events: ok }), NOW)).toEqual([]);
		expect(script.rowsFromBody(body({ visit: 1.5, events: ok }), NOW)).toEqual([]);
		expect(script.rowsFromBody(body({ events: 'x' }), NOW)).toEqual([]);
		expect(script.rowsFromBody('not json', NOW)).toEqual([]);
		expect(script.rowsFromBody('null', NOW)).toEqual([]);
		expect(script.rowsFromBody(undefined, NOW)).toEqual([]);
		expect(script.rowsFromBody(body({ events: ok }) + ' '.repeat(20000), NOW)).toEqual([]);
	});

	it('reads at most 50 events per batch', () => {
		const events = Array.from({ length: 80 }, () => ({ event: 'export', fields: { grade: '1' } }));
		expect(script.rowsFromBody(body({ events }), NOW)).toHaveLength(50);
	});
});
