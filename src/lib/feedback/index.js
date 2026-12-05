// The browser's one usage log and feedback-banner rule, wired to the real storage and network.
import { FEEDBACK_SURVEY_URL, LOG_ENDPOINT } from './config.js';
import { createTelemetry } from './telemetry.js';
import { createBannerRule } from './banner.js';

export { FEEDBACK_SURVEY_URL };

function browserStorage() {
	try {
		return window.localStorage;
	} catch {
		return null; // blocked by the browser
	}
}

// The dev server (and the Playwright tests, which run on it) must not write to the real log. To
// test logging locally, run this once in the browser console and reload:
//   localStorage.setItem('brailletools-dev-logging', '1')
function devLoggingOn() {
	try {
		return window.localStorage.getItem('brailletools-dev-logging') === '1';
	} catch {
		return false;
	}
}
const endpoint = import.meta.env.DEV && !devLoggingOn() ? null : LOG_ENDPOINT;

const nav = typeof navigator === 'undefined' ? {} : /** @type {any} */ (navigator);
const asksNotToTrack = nav.globalPrivacyControl === true || nav.doNotTrack === '1';

export const telemetry = createTelemetry({
	storage: browserStorage(),
	endpoint,
	optedOutByBrowser: asksNotToTrack,
	newId: () => crypto.randomUUID(),
	send: (body, ending) => {
		const url = /** @type {string} */ (endpoint);
		if (import.meta.env.DEV)
			console.info('[usage log] sending', ending ? '(page closing)' : '', body);
		// As the page closes, an ordinary request may be cut off; a beacon is made for this.
		if (ending && nav.sendBeacon?.(url, new Blob([body], { type: 'text/plain' }))) return;
		// text/plain keeps this a simple request (no pre-flight); nothing identifying is attached.
		fetch(url, {
			method: 'POST',
			body,
			headers: { 'content-type': 'text/plain' },
			// no-cors: the collector (a Google Apps Script) answers with a redirect and no CORS
			// headers; the data has already been written, and the answer is never read.
			mode: 'no-cors',
			keepalive: true,
			credentials: 'omit',
			referrerPolicy: 'no-referrer'
		})
			.then(() => import.meta.env.DEV && console.info('[usage log] request sent'))
			.catch((error) => import.meta.env.DEV && console.info('[usage log] failed', error));
	}
});

// Local development only: say what happens to each event, so a missing row can be explained.
if (import.meta.env.DEV) {
	const log = telemetry.log;
	telemetry.log = (event, fields) => {
		const queued = log(event, fields);
		console.info('[usage log]', queued ? 'queued' : 'NOT queued (off or invalid)', event, fields);
		return queued;
	};
}

// Whatever is waiting goes out when the tab is hidden (switching away, or the page going to the
// background). Closing the page is handled by the page itself, which logs the last outcome first.
if (typeof document !== 'undefined') {
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'hidden') telemetry.flush();
	});
}

export const bannerRule = createBannerRule({
	storage: browserStorage(),
	now: () => Date.now(),
	random: () => Math.random()
});
