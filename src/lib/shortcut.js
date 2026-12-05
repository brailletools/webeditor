// Matching a "Ctrl+Alt+letter" shortcut by the letter the person typed, whatever their keyboard.
//
// event.code names the physical key (the F key of a Dvorak keyboard is "KeyY"), so it matches the
// wrong key on any layout that is not QWERTY. event.key names the letter, except that on a Mac,
// holding Option types a symbol instead ("ƒ" for F, "∆" for J). So accept both the letter and
// that symbol.

/** What Option+letter types on a Mac, for the letters used as shortcuts. */
const MAC_OPTION_SYMBOLS = /** @type {Record<string, string>} */ ({ f: 'ƒ', j: '∆' });

/**
 * @param {{ctrlKey: boolean, altKey: boolean, key: string}} event
 * @param {'f' | 'j'} letter
 */
export function isCtrlAltShortcut(event, letter) {
	if (!event.ctrlKey || !event.altKey) return false;
	return event.key.toLowerCase() === letter || event.key === MAC_OPTION_SYMBOLS[letter];
}
