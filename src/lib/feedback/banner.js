// When to offer the feedback survey. Once someone has used brailletools for 3 minutes in all
// (counting this visit and earlier ones), a visit that has lasted over 30 seconds may be offered
// it. So a first look, or a quick copy-and-leave, is never interrupted. It is offered only now
// and then (less often after the first time). Closing it without opening the survey (people are
// busy) only delays the next offer; it stops for good only once the survey has been opened or "Don't ask again" was chosen.
// What is remembered (in this browser only) is the minutes of use so far, how many times it was
// shown, whether the survey was opened and when it was last shown. None of it is sent anywhere.

export const BANNER_KEY = 'brailletools-feedback-banner';
/** Use, summed over all visits including this one, before the survey may be offered (seconds the page was in view). */
export const MIN_TOTAL_SECONDS = 3 * 60;
/** How long the current visit must have lasted (seconds the page was in view). */
export const MIN_SESSION_SECONDS = 30;
const DAYS_BETWEEN = 14;
/** The chance of showing it in a visit that qualifies: the first time, and after it has been shown. */
export const FIRST_CHANCE = 0.25;
export const LATER_CHANCE = 0.1;

/**
 * @param {{storage: Pick<Storage, 'getItem' | 'setItem'> | null, now: () => number,
 *          random: () => number}} deps
 */
export function createBannerRule({ storage, now, random }) {
	/** @type {{opened: boolean, declined: boolean, lastShown: number, totalSeconds: number, timesShown: number}} */
	let state = { opened: false, declined: false, lastShown: 0, totalSeconds: 0, timesShown: 0 };
	try {
		const saved = JSON.parse(storage?.getItem(BANNER_KEY) ?? 'null');
		if (saved) {
			state = {
				opened: saved.opened === true,
				declined: saved.declined === true,
				lastShown: Number(saved.lastShown) || 0,
				totalSeconds: Number(saved.totalSeconds) || 0,
				timesShown: Number(saved.timesShown) || 0
			};
		}
	} catch {
		// unreadable storage: treat it as the first visit
	}
	const save = () => {
		try {
			storage?.setItem(BANNER_KEY, JSON.stringify(state));
		} catch {
			// blocked storage: the choice lasts for this visit only
		}
	};
	let sessionSeconds = 0;
	let shownThisVisit = false;
	let rolledThisVisit = false;

	return {
		/** Seconds the page has been in view during this visit. */
		sessionSeconds: () => sessionSeconds,
		/** Seconds of use: call regularly while the page is in view. */
		addActiveSeconds(/** @type {number} */ seconds) {
			sessionSeconds += seconds;
			state.totalSeconds += seconds;
			save();
		},
		/**
		 * Call after each addActiveSeconds(). True means: the banner is due. The chance is rolled
		 * once per visit, the first time the visit is long enough. The page shows it at a break in
		 * the person's activity, and then calls shown().
		 */
		offer() {
			if (state.opened || state.declined || shownThisVisit || rolledThisVisit) return false;
			if (state.totalSeconds < MIN_TOTAL_SECONDS || sessionSeconds <= MIN_SESSION_SECONDS)
				return false;
			if (now() - state.lastShown < DAYS_BETWEEN * 86_400_000) return false;
			rolledThisVisit = true;
			if (random() >= (state.timesShown === 0 ? FIRST_CHANCE : LATER_CHANCE)) return false;
			shownThisVisit = true;
			return true;
		},
		/** The invitation is now on screen: start the wait before the next one, and lower the chance. */
		shown() {
			state.lastShown = now();
			state.timesShown += 1;
			save();
		},
		/** "Don't ask again" was chosen: never offer it by itself again (Settings and Ctrl+Alt+F still work). */
		declineForever() {
			state.declined = true;
			save();
		},
		/** The survey was opened: do not offer it again. (Closing the invitation does not call this.) */
		surveyOpened() {
			state.opened = true;
			save();
		}
	};
}
