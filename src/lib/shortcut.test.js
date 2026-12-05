import { describe, it, expect } from 'vitest';
import { isCtrlAltShortcut } from './shortcut.js';

const press = (/** @type {string} */ key, ctrlKey = true, altKey = true) => ({
	key,
	ctrlKey,
	altKey
});

describe('isCtrlAltShortcut', () => {
	it('matches the letter typed, in either case', () => {
		expect(isCtrlAltShortcut(press('f'), 'f')).toBe(true);
		expect(isCtrlAltShortcut(press('F'), 'f')).toBe(true);
		expect(isCtrlAltShortcut(press('j'), 'j')).toBe(true);
	});
	it('matches the symbol a Mac types with Option held', () => {
		expect(isCtrlAltShortcut(press('ƒ'), 'f')).toBe(true);
		expect(isCtrlAltShortcut(press('∆'), 'j')).toBe(true);
	});
	it('does not match other letters, or the other shortcut', () => {
		expect(isCtrlAltShortcut(press('g'), 'f')).toBe(false);
		expect(isCtrlAltShortcut(press('ƒ'), 'j')).toBe(false);
		expect(isCtrlAltShortcut(press('u'), 'f')).toBe(false); // Dvorak: the physical F-position key
	});
	it('needs both Ctrl and Alt', () => {
		expect(isCtrlAltShortcut(press('f', true, false), 'f')).toBe(false);
		expect(isCtrlAltShortcut(press('f', false, true), 'f')).toBe(false);
	});
});
