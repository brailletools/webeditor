// Where feedback and usage logging go. Both are public values, not secrets.

/**
 * The feedback survey (UW HSD exempt study STUDY00027193). The banner opens this address exactly
 * as written: nothing is ever added to it, so the survey cannot be linked to the usage log.
 */
export const FEEDBACK_SURVEY_URL =
	'https://docs.google.com/forms/d/e/1FAIpQLSe29SF7iRQv3hXf-hTUnF2ZtCCGvNUwXc8zevXbp6w31u4G3g/viewform';

/**
 * Where usage events are posted: a Google Apps Script that appends allowlisted events to a Sheet
 * and stores no IP address (see collector/README.md). `null` keeps logging off.
 * @type {string | null}
 */
export const LOG_ENDPOINT =
	'https://script.google.com/macros/s/AKfycbzUt5-jBgrsYefyFRkptz87_NZ3H0suBwwqKlMbk5r2h7xMq67Ja-pmsB9IybCPmE6i9Q/exec';
