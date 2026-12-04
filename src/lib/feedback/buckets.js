// Turns exact measurements into the coarse buckets the study protocol allows. Only the
// bucket ever leaves the browser, never the number behind it.

/** @param {number} cells */
export function cellsDetectedBucket(cells) {
	if (!(cells >= 1)) return '0';
	if (cells <= 20) return '1-20';
	if (cells <= 200) return '21-200';
	return '200+';
}

/** @param {number} characters how many braille characters the document has */
export function lengthBucket(characters) {
	if (!(characters >= 1)) return '0';
	if (characters <= 200) return '1-200';
	if (characters <= 2000) return '201-2000';
	if (characters <= 20000) return '2001-20000';
	return '20000+';
}

/** @param {number} seconds how long the page was in view during the visit */
export function sessionLengthBucket(seconds) {
	const minutes = seconds / 60;
	if (minutes < 1) return '<1m';
	if (minutes < 5) return '1-5m';
	if (minutes < 15) return '5-15m';
	if (minutes < 60) return '15-60m';
	return '60m+';
}

/** @param {number} count paragraphs, or equations */
export function countBucket(count) {
	if (!(count >= 1)) return '0';
	if (count <= 5) return '1-5';
	if (count <= 20) return '6-20';
	return '21+';
}

/** @param {number} px median cell width in the photo's own pixels */
export function cellSizeBucket(px) {
	if (px < 15) return '<15px';
	if (px <= 45) return '15-45px';
	return '>45px';
}

/** @param {number} degrees page tilt, either direction */
export function tiltBucket(degrees) {
	const tilt = Math.abs(degrees);
	if (tilt < 2) return '<2°';
	if (tilt <= 8) return '2-8°';
	return '>8°';
}

/** @param {number} seconds */
export function latencyBucket(seconds) {
	if (seconds < 1) return '<1s';
	if (seconds < 5) return '1-5s';
	if (seconds < 15) return '5-15s';
	return '15s+';
}

/** @param {number} readings how many photo readings this visit, counting this one */
export function retryBucket(readings) {
	if (readings <= 1) return '1';
	if (readings === 2) return '2';
	return '3+';
}

/**
 * Which of the reading toggles a reading used.
 * @param {{rotation?: number, side?: string, light?: string}} how
 */
export function togglesUsed({ rotation = 0, side = 'front', light = 'top' }) {
	const used = [];
	if (rotation !== 0) used.push('rotated');
	if (side !== 'front') used.push('flipped_side');
	if (light !== 'top') used.push('inverted_light');
	return used;
}
