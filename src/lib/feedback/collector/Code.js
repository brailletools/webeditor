// @ts-nocheck: Google Apps Script, not part of the app build
/* eslint-disable no-unused-vars -- doPost and doGet are called by Google, not by this file */
/* global SpreadsheetApp, ContentService, LockService */
// Usage-log collector for brailletools (UW HSD exempt study STUDY00027193).
//
// This file is pasted into a Google Apps Script project bound to a Google Sheet (see README.md).
// It is the only code that sees what the browser sends. It checks every event against the same
// fixed lists the page uses and appends one row per event to the sheet. Anything not on the lists
// is dropped. Apps Script never gives a script the sender's IP address, and this code stores none.
//
// Keep ALLOWED in step with EVENTS in ../telemetry.js: collector.test.js fails if they differ.

// ALLOWED START
const ALLOWED = {
	ocr: {
		cells_detected_bucket: ['0', '1-20', '21-200', '200+'],
		cell_size_bucket: ['<15px', '15-45px', '>45px'],
		tilt_bucket: ['<2°', '2-8°', '>8°'],
		ocr_retry_in_session: ['1', '2', '3+'],
		toggles_used: { subsetOf: ['rotated', 'flipped_side', 'inverted_light'] },
		ocr_backend: ['webgpu', 'wasm'],
		latency_bucket: ['<1s', '1-5s', '5-15s', '15s+']
	},
	session: {
		session_length_bucket: ['<1m', '1-5m', '5-15m', '15-60m', '60m+'],
		ocr_readings_bucket: ['0', '1-5', '6-20', '21+'],
		imports_bucket: ['0', '1-5', '6-20', '21+'],
		exports_bucket: ['0', '1-5', '6-20', '21+'],
		uses_nemeth: ['yes', 'no']
	},
	outcome: {
		post_ocr_outcome: ['exported_as_is', 'edited_then_exported', 'rescanned', 'abandoned']
	},
	import: { import_format: ['brf', 'tex', 'md', 'html', 'docx', 'ocr'] },
	document: {
		doc_when: ['loaded', 'exported'],
		doc_length_bucket: ['0', '1-200', '201-2000', '2001-20000', '20000+'],
		doc_paragraphs_bucket: ['0', '1-5', '6-20', '21+'],
		doc_equations_bucket: ['0', '1-5', '6-20', '21+'],
		uses_nemeth: ['yes', 'no']
	},
	export: {
		export_format: ['brf', 'tex', 'md', 'html', 'docx', 'ocr'],
		grade: ['1', '2', 'math']
	}
};
// ALLOWED END

const SHEET_NAME = 'log';
const MAX_BODY_CHARS = 20000;
const MAX_EVENTS = 50;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Every field name, in a fixed order: these are the sheet's columns after the first four. */
function fieldNames() {
	const names = [];
	for (const schema of Object.values(ALLOWED)) {
		for (const name of Object.keys(schema)) if (!names.includes(name)) names.push(name);
	}
	return names;
}

function header() {
	return ['received', 'id', 'visit', 'event'].concat(fieldNames());
}

/**
 * Turns the text the browser posted into sheet rows, or [] if it is not a valid batch.
 * @param {string} text
 * @param {Date} now
 * @returns {string[][]}
 */
function rowsFromBody(text, now) {
	if (typeof text !== 'string' || text.length > MAX_BODY_CHARS) return [];
	let batch;
	try {
		batch = JSON.parse(text);
	} catch {
		return [];
	}
	if (!batch || batch.v !== 1 || typeof batch.id !== 'string' || !ID_PATTERN.test(batch.id)) {
		return [];
	}
	if (!Number.isInteger(batch.visit) || batch.visit < 0 || batch.visit > 1000000) return [];
	if (!Array.isArray(batch.events)) return [];

	const columns = fieldNames();
	const rows = [];
	for (const item of batch.events.slice(0, MAX_EVENTS)) {
		const schema =
			item && Object.prototype.hasOwnProperty.call(ALLOWED, item.event)
				? ALLOWED[item.event]
				: null;
		if (!schema || !item.fields || typeof item.fields !== 'object') continue;
		const cells = {};
		for (const name of Object.keys(schema)) {
			const allowed = schema[name];
			const value = item.fields[name];
			if (Array.isArray(allowed)) {
				if (typeof value === 'string' && allowed.includes(value)) cells[name] = value;
			} else if (Array.isArray(value) && value.every((x) => allowed.subsetOf.includes(x))) {
				cells[name] = Array.from(new Set(value)).sort().join('|');
			}
		}
		if (!Object.keys(cells).length) continue;
		rows.push(
			[now.toISOString(), batch.id, String(batch.visit), item.event].concat(
				columns.map((name) => (name in cells ? cells[name] : ''))
			)
		);
	}
	return rows;
}

function sheet() {
	const book = SpreadsheetApp.getActiveSpreadsheet();
	let tab = book.getSheetByName(SHEET_NAME);
	if (!tab) tab = book.insertSheet(SHEET_NAME);
	if (tab.getLastRow() === 0) tab.appendRow(header());
	return tab;
}

/** The web app's entry point for POST requests. The browser never reads the answer. */
function doPost(e) {
	const rows = rowsFromBody(e && e.postData ? e.postData.contents : '', new Date());
	if (rows.length) {
		const lock = LockService.getScriptLock();
		lock.waitLock(10000);
		try {
			const tab = sheet();
			tab.getRange(tab.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
		} finally {
			lock.releaseLock();
		}
	}
	return ContentService.createTextOutput('ok');
}

/** Visiting the address in a browser shows nothing about the data. */
function doGet() {
	return ContentService.createTextOutput('brailletools usage log collector');
}
