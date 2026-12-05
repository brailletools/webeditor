import { describe, it, expect } from 'vitest';
import {
	createBannerRule,
	BANNER_KEY,
	MIN_TOTAL_SECONDS,
	MIN_SESSION_SECONDS,
	FIRST_CHANCE,
	LATER_CHANCE
} from './banner.js';
import { FEEDBACK_SURVEY_URL } from './config.js';

function memory() {
	/** @type {Map<string, string>} */
	const data = new Map();
	return {
		getItem: (/** @type {string} */ k) => data.get(k) ?? null,
		setItem: (/** @type {string} */ k, /** @type {string} */ v) => void data.set(k, String(v))
	};
}

const DAY = 86_400_000;

/**
 * A rule for a returning person, with `before` seconds of use already saved, in a visit that
 * has now lasted `session` seconds.
 */
function visit({
	before = 0,
	session = 0,
	storage = memory(),
	now = () => 1e12,
	random = () => 0
}) {
	if (before) {
		const earlier = createBannerRule({ storage, now, random });
		earlier.addActiveSeconds(before);
	}
	const rule = createBannerRule({ storage, now, random });
	if (session) rule.addActiveSeconds(session);
	return { rule, storage };
}

describe('feedback banner rule', () => {
	it('is not due before 3 minutes of use in all', () => {
		expect(visit({ session: MIN_TOTAL_SECONDS - 5 }).rule.offer()).toBe(false);
		expect(visit({ before: 100, session: 70 }).rule.offer()).toBe(false);
	});
	it('can be due within a single visit once it reaches 3 minutes', () => {
		expect(visit({ session: MIN_TOTAL_SECONDS }).rule.offer()).toBe(true);
	});
	it('counts earlier visits towards the 3 minutes', () => {
		expect(visit({ before: 150, session: 40 }).rule.offer()).toBe(true);
	});
	it('needs the current visit to last more than 30 seconds, even with plenty of earlier use', () => {
		expect(visit({ before: 600, session: MIN_SESSION_SECONDS }).rule.offer()).toBe(false);
		expect(visit({ before: 600, session: MIN_SESSION_SECONDS + 1 }).rule.offer()).toBe(true);
	});
	it('rolls the chance once per visit, not on every check', () => {
		let rolls = 0;
		const { rule } = visit({ session: 300, random: () => (rolls++, 0.99) });
		for (let i = 0; i < 20; i++) expect(rule.offer()).toBe(false);
		expect(rolls).toBe(1);
	});
	it('is due only once per visit', () => {
		const { rule } = visit({ session: 300 });
		expect(rule.offer()).toBe(true);
		expect(rule.offer()).toBe(false);
	});
	it('has a 1 in 4 chance the first time, and 1 in 10 once it has been shown', () => {
		const storage = memory();
		const roll = (/** @type {number} */ value) =>
			visit({ before: 300, session: 60, storage, random: () => value }).rule;
		// first time: 0.2 is under 1 in 4, 0.3 is not
		expect(roll(0.3).offer()).toBe(false);
		const first = roll(FIRST_CHANCE - 0.01);
		expect(first.offer()).toBe(true);
		first.shown();
		// later, after the wait: 0.2 would have passed before, now it does not; 0.09 does
		const later = createBannerRule({ storage, now: () => 1e12 + 15 * DAY, random: () => 0.2 });
		later.addActiveSeconds(60);
		expect(later.offer()).toBe(false);
		const lucky = createBannerRule({
			storage,
			now: () => 1e12 + 15 * DAY,
			random: () => LATER_CHANCE - 0.01
		});
		lucky.addActiveSeconds(60);
		expect(lucky.offer()).toBe(true);
		expect(LATER_CHANCE).toBe(0.1);
	});
	it('waits two weeks after the banner was shown', () => {
		const storage = memory();
		let now = 1e12;
		const first = visit({ before: 200, session: 60, storage, now: () => now });
		expect(first.rule.offer()).toBe(true);
		first.rule.shown();
		now += 13 * DAY;
		expect(visit({ session: 60, storage, now: () => now }).rule.offer()).toBe(false);
		now += 2 * DAY;
		expect(visit({ session: 60, storage, now: () => now }).rule.offer()).toBe(true);
	});
	it('is not used up when it was due but never shown', () => {
		const storage = memory();
		expect(visit({ before: 200, session: 60, storage }).rule.offer()).toBe(true);
		expect(visit({ session: 60, storage }).rule.offer()).toBe(true);
	});
	it('never shows again once the survey was opened', () => {
		const { rule, storage } = visit({ before: 200, session: 60 });
		rule.surveyOpened();
		expect(JSON.parse(storage.getItem(BANNER_KEY) ?? 'null').opened).toBe(true);
		expect(visit({ session: 60, storage }).rule.offer()).toBe(false);
	});
	it('never offers itself again once "Don\'t ask again" was chosen', () => {
		const { rule, storage } = visit({ before: 200, session: 60 });
		rule.declineForever();
		expect(JSON.parse(storage.getItem(BANNER_KEY) ?? 'null').declined).toBe(true);
		expect(visit({ session: 60, storage }).rule.offer()).toBe(false);
	});
	it('is only delayed, not stopped, when it was shown and closed without opening the survey', () => {
		const storage = memory();
		let now = 1e12;
		const first = visit({ before: 200, session: 60, storage, now: () => now });
		expect(first.rule.offer()).toBe(true);
		first.rule.shown(); // shown, then closed ("Not now", Escape or ignored): nothing else is recorded
		expect(JSON.parse(storage.getItem(BANNER_KEY) ?? 'null').opened).toBe(false);
		expect(visit({ session: 60, storage, now: () => now }).rule.offer()).toBe(false);
		now += 15 * DAY;
		expect(visit({ session: 60, storage, now: () => now }).rule.offer()).toBe(true);
	});
	it('works with blocked storage, counting only this visit', () => {
		const rule = createBannerRule({ storage: null, now: () => 1e12, random: () => 0 });
		rule.addActiveSeconds(60);
		expect(rule.offer()).toBe(false);
		rule.addActiveSeconds(MIN_TOTAL_SECONDS);
		expect(rule.offer()).toBe(true);
	});
});

describe('survey link', () => {
	it('carries no query or fragment, so nothing can ride along to the survey', () => {
		const url = new URL(FEEDBACK_SURVEY_URL);
		expect(url.search).toBe('');
		expect(url.hash).toBe('');
	});
});
