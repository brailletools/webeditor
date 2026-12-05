import { describe, it, expect } from 'vitest';
import { createTelemetry, cleanEvent, STORAGE_KEY } from './telemetry.js';

function memory() {
	/** @type {Map<string, string>} */
	const data = new Map();
	return {
		getItem: (/** @type {string} */ k) => data.get(k) ?? null,
		setItem: (/** @type {string} */ k, /** @type {string} */ v) => void data.set(k, String(v)),
		removeItem: (/** @type {string} */ k) => void data.delete(k),
		data
	};
}
/** @param {Record<string, any>} [extra] */
function make(extra = {}) {
	const storage = memory();
	/** @type {any[]} */
	const sent = [];
	/** @type {(() => void)[]} */
	const timers = [];
	let n = 0;
	const t = createTelemetry({
		storage,
		endpoint: 'https://log.example/e',
		send: (b, ending) => sent.push({ ...JSON.parse(b), ending }),
		newId: () => `id-${++n}`,
		schedule: (fn) => timers.push(fn) - 1,
		cancel: (h) => void (timers[/** @type {number} */ (h)] = () => {}),
		...extra
	});
	// the pause timer fires
	const pause = () => timers.slice().forEach((fn) => fn());
	return { t, sent, storage, pause };
}

describe('cleanEvent', () => {
	it('keeps a random document id, and drops anything else in that field (such as a file name)', () => {
		const id = '123e4567-e89b-42d3-a456-426614174000';
		expect(cleanEvent('export', { doc_id: id, grade: '1' })).toEqual({ doc_id: id, grade: '1' });
		expect(cleanEvent('export', { doc_id: 'my-thesis.brf', grade: '1' })).toEqual({ grade: '1' });
		expect(cleanEvent('export', { doc_id: 'my-thesis.brf' })).toBeNull();
	});
	it('keeps only allowed fields and values', () => {
		expect(
			cleanEvent('ocr', {
				cells_detected_bucket: '21-200',
				latency_bucket: '12 seconds', // not a bucket
				filename: 'secret.jpg', // not a field
				toggles_used: ['rotated', 'rotated']
			})
		).toEqual({ cells_detected_bucket: '21-200', toggles_used: ['rotated'] });
	});
	it('allows the document categories, including whether Nemeth math is used', () => {
		expect(
			cleanEvent('document', {
				doc_when: 'exported',
				doc_length_bucket: '2001-20000',
				doc_paragraphs_bucket: '6-20',
				doc_equations_bucket: '1-5',
				uses_nemeth: 'yes',
				text: 'a b c'
			})
		).toEqual({
			doc_when: 'exported',
			doc_length_bucket: '2001-20000',
			doc_paragraphs_bucket: '6-20',
			doc_equations_bucket: '1-5',
			uses_nemeth: 'yes'
		});
		expect(cleanEvent('document', { doc_length_bucket: '4312' })).toBeNull();
	});
	it('allows the session summary and nothing else in it', () => {
		expect(
			cleanEvent('session', {
				session_length_bucket: '5-15m',
				ocr_readings_bucket: '1-5',
				imports_bucket: '1-5',
				exports_bucket: '0',
				uses_nemeth: 'no',
				first_words: 'hello'
			})
		).toEqual({
			session_length_bucket: '5-15m',
			ocr_readings_bucket: '1-5',
			imports_bucket: '1-5',
			exports_bucket: '0',
			uses_nemeth: 'no'
		});
	});
	it('drops unknown events and empty events', () => {
		expect(cleanEvent('keystroke', { a: 1 })).toBeNull();
		expect(cleanEvent('export', { export_format: 'pdf' })).toBeNull();
		expect(cleanEvent('ocr', { toggles_used: ['rotated', 'text'] })).toBeNull();
	});
});

describe('telemetry', () => {
	it('sends a clean batch with the id and visit number after a pause', () => {
		const { t, sent, pause } = make();
		expect(t.log('import', { import_format: 'brf', text: 'hello' })).toBe(true);
		expect(t.log('export', { export_format: 'tex', grade: '2' })).toBe(true);
		expect(sent).toEqual([]); // still collecting
		pause();
		expect(sent).toEqual([
			{
				v: 1,
				id: 'id-1',
				visit: 1,
				ending: false,
				events: [
					{ event: 'import', fields: { import_format: 'brf' } },
					{ event: 'export', fields: { export_format: 'tex', grade: '2' } }
				]
			}
		]);
	});
	it('sends what is waiting when asked, and marks a closing page', () => {
		const { t, sent } = make();
		t.log('import', { import_format: 'md' });
		t.flush({ ending: true });
		expect(sent).toHaveLength(1);
		expect(sent[0].ending).toBe(true);
	});
	it('sends nothing twice and nothing when empty', () => {
		const { t, sent, pause } = make();
		t.flush();
		t.log('import', { import_format: 'md' });
		t.flush();
		pause();
		t.flush();
		expect(sent).toHaveLength(1);
	});
	it('sends nothing without a collector address', () => {
		const { t, sent } = make({ endpoint: null });
		expect(t.isSending()).toBe(false);
		expect(t.log('import', { import_format: 'brf' })).toBe(false);
		t.flush();
		expect(sent).toEqual([]);
	});
	it('sends nothing once turned off, drops what was waiting, and remembers that', () => {
		const { t, sent, storage } = make();
		t.log('import', { import_format: 'brf' });
		t.setEnabled(false);
		expect(t.log('import', { import_format: 'md' })).toBe(false);
		t.flush();
		expect(sent).toEqual([]);
		const again = createTelemetry({ storage, endpoint: 'x', send: () => {}, newId: () => 'z' });
		expect(again.isSettingOn()).toBe(false);
	});
	it('never logs a browser that asks not to be tracked, even if the setting is on', () => {
		const { t, sent } = make({ optedOutByBrowser: true });
		expect(t.isSettingOn()).toBe(true);
		expect(t.isEnabled()).toBe(false);
		t.log('import', { import_format: 'brf' });
		t.flush();
		expect(sent).toEqual([]);
	});
	it('counts visits and keeps the id across visits', () => {
		const { storage } = make();
		const again = createTelemetry({ storage, endpoint: 'x', send: () => {}, newId: () => 'new' });
		const saved = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null');
		expect(saved).toEqual({ enabled: true, id: 'id-1', visits: 2 });
		expect(again.isEnabled()).toBe(true);
	});
	it('resetting gives a new id, and events waiting under the old id are not sent', () => {
		const { t, sent, storage } = make();
		t.log('import', { import_format: 'brf' });
		t.resetId();
		t.flush();
		expect(sent).toEqual([]);
		t.log('import', { import_format: 'tex' });
		t.flush();
		expect(sent[0].id).toBe('id-2');
		expect(sent[0].visit).toBe(1);
		expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null').id).toBe('id-2');
	});
	it('still works when storage is blocked', () => {
		const { t, sent } = make({ storage: null });
		expect(t.log('import', { import_format: 'docx' })).toBe(true);
		t.flush();
		expect(sent).toHaveLength(1);
	});
	it('never lets a failing sender break the editor', () => {
		const { t } = make({
			send: () => {
				throw new Error('offline');
			}
		});
		t.log('import', { import_format: 'brf' });
		expect(() => t.flush()).not.toThrow();
	});
});
