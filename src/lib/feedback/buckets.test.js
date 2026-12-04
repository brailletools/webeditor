import { describe, it, expect } from 'vitest';
import {
	cellsDetectedBucket,
	lengthBucket,
	sessionLengthBucket,
	countBucket,
	cellSizeBucket,
	tiltBucket,
	latencyBucket,
	retryBucket,
	togglesUsed
} from './buckets.js';

describe('buckets', () => {
	it('puts cell counts in the protocol buckets', () => {
		expect([0, 1, 20, 21, 200, 201].map(cellsDetectedBucket)).toEqual([
			'0',
			'1-20',
			'1-20',
			'21-200',
			'21-200',
			'200+'
		]);
		expect(cellsDetectedBucket(NaN)).toBe('0');
	});
	it('buckets cell size, tilt (either way), latency and retries', () => {
		expect([14.9, 15, 45, 45.1].map(cellSizeBucket)).toEqual([
			'<15px',
			'15-45px',
			'15-45px',
			'>45px'
		]);
		expect([-1, 1.9, 2, -8, 8.1].map(tiltBucket)).toEqual(['<2°', '<2°', '2-8°', '2-8°', '>8°']);
		expect([0.5, 1, 4.9, 5, 14.9, 15].map(latencyBucket)).toEqual([
			'<1s',
			'1-5s',
			'1-5s',
			'5-15s',
			'5-15s',
			'15s+'
		]);
		expect([1, 2, 3, 9].map(retryBucket)).toEqual(['1', '2', '3+', '3+']);
	});
	it('buckets document length and counts of paragraphs and equations', () => {
		expect([0, 1, 200, 201, 2000, 2001, 20000, 20001].map(lengthBucket)).toEqual([
			'0',
			'1-200',
			'1-200',
			'201-2000',
			'201-2000',
			'2001-20000',
			'2001-20000',
			'20000+'
		]);
		expect([0, 1, 5, 6, 20, 21].map(countBucket)).toEqual([
			'0',
			'1-5',
			'1-5',
			'6-20',
			'6-20',
			'21+'
		]);
	});
	it('buckets how long a visit lasted', () => {
		expect([0, 59, 60, 299, 300, 899, 900, 3599, 3600].map(sessionLengthBucket)).toEqual([
			'<1m',
			'<1m',
			'1-5m',
			'1-5m',
			'5-15m',
			'5-15m',
			'15-60m',
			'15-60m',
			'60m+'
		]);
	});
	it('names the toggles a reading used', () => {
		expect(togglesUsed({})).toEqual([]);
		expect(togglesUsed({ rotation: 90, side: 'back', light: 'bottom' })).toEqual([
			'rotated',
			'flipped_side',
			'inverted_light'
		]);
	});
});
