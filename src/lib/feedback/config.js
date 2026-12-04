// Where feedback and usage logging go. Both are public values, not secrets.

/**
 * The feedback survey (UW HSD exempt study STUDY00027193). The banner opens this address exactly
 * as written: nothing is ever added to it, so the survey cannot be linked to the usage log.
 */
export const FEEDBACK_SURVEY_URL =
	'https://docs.google.com/forms/d/e/1FAIpQLSe29SF7iRQv3hXf-hTUnF2ZtCCGvNUwXc8zevXbp6w31u4G3g/viewform';

/**
 * Where usage events are posted. `null` keeps logging off: nothing leaves the browser until a
 * collector exists that stores no IP address (see the usage logging section of the checklist).
 * @type {string | null}
 */
export const LOG_ENDPOINT = null;
