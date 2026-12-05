// @ts-nocheck
import { test, expect } from '@playwright/test';

/** @param {import('@playwright/test').Page} page */
async function waitForAppReady(page) {
	const output = page.getByTestId('second-pane-output');
	await expect(output).toBeEnabled({ timeout: 15000 });
	await expect(output).not.toHaveValue('', { timeout: 15000 });
}

const DEBOUNCE_SETTLE_MS = 600; // > sync.svelte.js's 250ms debounce, plus translation time

test.describe('Second-pane format switching', () => {
	test('switching to Markdown and back to LaTeX does not lose or corrupt content', async ({
		page
	}) => {
		await page.goto('/');
		await waitForAppReady(page);

		const secondPane = page.getByTestId('second-pane-output');
		const latexBefore = await secondPane.inputValue();

		await page.selectOption('#second-pane-format', 'markdown');
		await expect(page.locator('h3', { hasText: 'Markdown' })).toBeVisible();
		const markdownValue = await secondPane.inputValue();
		expect(markdownValue.length).toBeGreaterThan(0);

		await page.selectOption('#second-pane-format', 'latex');
		await expect(page.locator('h3', { hasText: 'LaTeX' })).toBeVisible();
		await expect(secondPane).toHaveValue(latexBefore);
	});

	test('editing the Markdown pane updates braille, and switching back to LaTeX reflects that edit (not stale)', async ({
		page
	}) => {
		await page.goto('/');
		await waitForAppReady(page);

		await page.selectOption('#second-pane-format', 'markdown');
		const secondPane = page.getByTestId('second-pane-output');
		const braillePane = page.locator('#braille-text');
		const brailleBefore = await braillePane.inputValue();

		await secondPane.click();
		await secondPane.press('End');
		await page.keyboard.type(' addedviamarkdown');
		await page.waitForTimeout(DEBOUNCE_SETTLE_MS);
		await expect(braillePane).not.toHaveValue(brailleBefore);

		// Regression test: DualDocument.applyMarkdownEdit() only updates
		// .markdown, not .latex -- the LaTeX pane must be freshly rendered
		// (renderLatex()) on switch, not read from a possibly-stale getter.
		// Note: toHaveValue (not toContainText) -- a <textarea>'s .value isn't
		// reflected in .textContent, so toContainText would always see "".
		await page.selectOption('#second-pane-format', 'latex');
		await expect(secondPane).toHaveValue(/addedviamarkdown/, { timeout: 5000 });
	});

	test('uploading a Markdown (.md) file loads it as a starting document', async ({ page }) => {
		await page.goto('/');
		await waitForAppReady(page);

		const braillePane = page.locator('#braille-text');
		const brailleBefore = await braillePane.inputValue();

		await page.locator('#braille-file').setInputFiles({
			name: 'upload.md',
			mimeType: 'text/markdown',
			buffer: Buffer.from('plain **bold** text')
		});
		// waitForAppReady() alone doesn't prove a *re*-load landed: the pane
		// stays enabled and non-empty (the old sample content) the whole time
		// a re-load is in flight, so that helper can't detect this transition
		// on its own -- wait for the content to actually differ from before.
		await expect(braillePane).not.toHaveValue(brailleBefore, { timeout: 15000 });

		const braille = await braillePane.inputValue();
		expect(braille).toMatch(/\^7[^^]*\^'/); // BOLD passage markers (^7 ... ^')
	});

	test('an unsupported Markdown construct on upload is flagged, not silently dropped, and "go to" navigates to it', async ({
		page
	}) => {
		await page.goto('/');
		await waitForAppReady(page);

		const braillePane = page.locator('#braille-text');
		const brailleBefore = await braillePane.inputValue();

		await page.locator('#braille-file').setInputFiles({
			name: 'upload.md',
			mimeType: 'text/markdown',
			buffer: Buffer.from('#### A Heading\n\nplain paragraph')
		});
		// Not asserting on exact braille content here: with real UEB Grade 2
		// translation "Heading" is *contracted* (e.g. part of it collapses to
		// a single cell), not spelled out literally -- "translated directly,
		// not dropped" is proven by the content actually changing (below) plus
		// the sync-issue banner confirming this paragraph was processed
		// (checked further down), not by the literal word surviving.
		await expect(braillePane).not.toHaveValue(brailleBefore, { timeout: 15000 });

		const issueButton = page.locator('section[aria-label="Sync issues"] button').first();
		await expect(issueButton).toBeVisible();
		await expect(issueButton).toContainText('Markdown pane');

		await issueButton.click();
		const isBrailleFocused = await page.evaluate(
			() => document.activeElement === document.querySelector('#braille-text')
		);
		expect(isBrailleFocused).toBe(true);
	});

	test('Ctrl+Alt+J jumps focus to the corresponding location in the other pane, and back', async ({
		page
	}) => {
		await page.goto('/');
		await waitForAppReady(page);

		const braillePane = page.locator('#braille-text');

		await braillePane.click();
		await braillePane.evaluate((el) => el.setSelectionRange(3, 3));
		await page.keyboard.press('Control+Alt+j');

		const secondFocused = await page.evaluate(
			() => document.activeElement === document.querySelector('[data-testid="second-pane-output"]')
		);
		expect(secondFocused).toBe(true);

		await page.keyboard.press('Control+Alt+j');
		const brailleFocused = await page.evaluate(
			() => document.activeElement === document.querySelector('#braille-text')
		);
		expect(brailleFocused).toBe(true);
	});

	test('uploading a LaTeX (.tex) file loads it as a starting document via Pandoc', async ({
		page
	}) => {
		test.slow(); // first Pandoc use lazy-loads a ~56MB wasm binary
		await page.goto('/');
		await waitForAppReady(page);

		const braillePane = page.locator('#braille-text');
		const brailleBefore = await braillePane.inputValue();

		await page.locator('#braille-file').setInputFiles({
			name: 'upload.tex',
			mimeType: 'text/x-tex',
			buffer: Buffer.from('\\textbf{Hello} World')
		});
		await expect(braillePane).not.toHaveValue(brailleBefore, { timeout: 45000 });

		const braille = await braillePane.inputValue();
		expect(braille).toMatch(/\^7[^^]*\^'/); // BOLD passage markers (^7 ... ^'), from \textbf{Hello}
	});
});

test.describe('Treat each braille line as a paragraph', () => {
	test('turning it on puts a paragraph break between lines in LaTeX without changing the braille', async ({
		page
	}) => {
		await page.goto('/');
		await waitForAppReady(page);
		await page.locator('#braille-file').setInputFiles({
			name: 'lines.brf',
			mimeType: 'text/plain',
			buffer: Buffer.from('HELLO\nWORLD\n')
		});
		const braille = page.locator('#braille-text');
		const secondPane = page.getByTestId('second-pane-output');
		await expect(braille).toHaveValue('HELLO\nWORLD\n', { timeout: 15000 });

		// Off by default: a single newline is just a wrapped line, so no paragraph break.
		const checkbox = page.getByLabel('Treat each braille line as a paragraph');
		await expect(checkbox).not.toBeChecked();
		// (to_latex() ends every paragraph with a blank line, so only look *between* content.)
		const hasParagraphBreak = async () => /\n\s*\n/.test((await secondPane.inputValue()).trim());
		expect(await hasParagraphBreak()).toBe(false);

		const settings = page.getByRole('button', { name: 'Settings' });
		const close = page.getByRole('button', { name: 'Close' });
		await settings.click();
		await checkbox.check();
		await close.click();
		await expect.poll(hasParagraphBreak, { timeout: 15000 }).toBe(true);
		await expect(braille).toHaveValue('HELLO\nWORLD\n'); // braille text untouched

		// ...and it sticks for the next upload.
		await page.locator('#braille-file').setInputFiles({
			name: 'more.brf',
			mimeType: 'text/plain',
			buffer: Buffer.from('ONE\nTWO\n')
		});
		await expect(braille).toHaveValue('ONE\nTWO\n', { timeout: 15000 });
		await expect.poll(hasParagraphBreak, { timeout: 15000 }).toBe(true);
		await expect(checkbox).toBeChecked();

		await settings.click();
		await checkbox.uncheck();
		await expect.poll(hasParagraphBreak, { timeout: 15000 }).toBe(false);
	});
});

test.describe('Settings dialog', () => {
	test('opens as a modal with the table and NVDA help, and returns focus when closed', async ({
		page
	}) => {
		await page.goto('/');
		await waitForAppReady(page);
		await expect(page.getByLabel('Braille table')).toBeHidden();

		const opener = page.getByRole('button', { name: 'Settings' });
		await opener.press('Enter');
		const dialog = page.getByRole('dialog', { name: 'Settings' });
		await expect(dialog).toBeVisible();
		await expect(dialog.getByLabel('Braille table')).toBeFocused();
		await expect(dialog.getByRole('heading', { name: 'NVDA setup' })).toBeVisible();

		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(opener).toBeFocused();

		await opener.click();
		await dialog.getByRole('button', { name: 'Close' }).click();
		await expect(dialog).toBeHidden();
	});

	test('the feedback shortcut and Tell us button open the invitation, which closes without a trace', async ({
		page
	}) => {
		await page.goto('/');
		await waitForAppReady(page);

		const dialog = page.getByRole('dialog', { name: 'Tell us how you use brailletools' });
		const surveyLink = dialog.getByRole('link', { name: 'Open the survey (new tab)' });

		// The shortcut opens it from anywhere, with focus on the survey link; Escape closes it.
		await page.keyboard.press('Control+Alt+f');
		await expect(dialog).toBeVisible();
		await expect(surveyLink).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();

		// "Not now" closes it too, and it can be asked for again straight away.
		await page.keyboard.press('Control+Alt+f');
		await expect(dialog).toBeVisible();
		await dialog.getByRole('button', { name: 'Not now' }).click();
		await expect(dialog).toBeHidden();

		// "Don't ask again" closes it, and the shortcut still works.
		await page.keyboard.press('Control+Alt+f');
		await dialog.getByRole('button', { name: "Don't ask again" }).click();
		await expect(dialog).toBeHidden();
		await page.keyboard.press('Control+Alt+f');
		await expect(dialog).toBeVisible();
		await page.keyboard.press('Escape');

		// The button in Settings closes Settings and opens it.
		await page.getByRole('button', { name: 'Settings' }).click();
		const settings = page.getByRole('dialog', { name: 'Settings' });
		await settings.getByRole('button', { name: /Tell us how you use this tool/ }).click();
		await expect(settings).toBeHidden();
		await expect(dialog).toBeVisible();
		await expect(surveyLink).toBeFocused();
	});
});

test.describe('HTML preview', () => {
	test('renders math as MathML, follows braille edits, and switches back to LaTeX', async ({
		page
	}) => {
		await page.goto('/');
		await waitForAppReady(page);
		const latexPane = page.getByTestId('second-pane-output');
		const latexBefore = await latexPane.inputValue();

		await page.selectOption('#second-pane-format', 'html');
		const preview = page.getByTestId('html-preview');
		await expect(preview.locator('math').first()).toBeAttached();
		await expect(latexPane).toBeHidden();

		const braille = page.locator('#braille-text');
		await braille.fill('zebra\n\n_%x .k 2_:');
		await expect(preview).toContainText('zebra', { timeout: 15000 });
		await expect(preview.locator('math')).toHaveCount(1);

		await braille.press('Control+Alt+j');
		await expect(preview).toBeFocused();
		await preview.press('Control+Alt+j');
		await expect(braille).toBeFocused();

		await page.selectOption('#second-pane-format', 'latex');
		await expect(preview).toHaveCount(0);
		await expect(latexPane).toHaveValue(/x = 2/);
		await expect(latexPane).not.toHaveValue(latexBefore);
	});
});

test('the footer says which versions are running', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByTestId('version-info')).toHaveText(
		/Web editor \d+\.\d+\.\d+.*braille-bridge\s+\d+\.\d+\.\d+/
	);
});
