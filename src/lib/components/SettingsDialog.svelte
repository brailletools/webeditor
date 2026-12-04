<script>
	// Settings popup. A native <dialog> opened with showModal() gives the accessible
	// behaviour for free: focus moves in and is contained, Escape closes it, the rest of
	// the page is inert, and focus returns to the Settings button afterwards.
	// The button itself is never disabled: the instructions must stay reachable even
	// while the settings can't be changed (e.g. if liblouis fails to start).
	// The "other side" button on the page points its aria-describedby at #side-help here,
	// which screen readers announce even while the dialog is closed.
	let {
		tables,
		selectedTable = $bindable(),
		onTableChange,
		tableDisabled = false,
		loadError = '',
		linesAreParagraphs = false,
		onLinesAreParagraphsChange,
		showSyncIssues = $bindable(false)
	} = $props();

	import { telemetry } from '$lib/feedback/index.js';

	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();

	// Usage logging: on unless turned off here or the browser asks not to be tracked.
	let logging = $state(telemetry.isSettingOn());
	let idResetMessage = $state('');
</script>

<button
	type="button"
	id="settings-button"
	aria-haspopup="dialog"
	onclick={() => {
		if (!dialog?.open) dialog?.showModal();
	}}
	class="px-4 py-2 text-sm font-medium rounded-lg border border-gray-300 bg-gray-50 text-gray-900 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:hover:bg-gray-800"
>
	Settings &amp; Instructions
</button>

<dialog
	bind:this={dialog}
	id="settings-dialog"
	aria-labelledby="settings-title"
	class="m-auto w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg border border-gray-300 bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/60 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
>
	<h2 id="settings-title" class="text-2xl mb-4">Settings &amp; Instructions</h2>

	<label for="braille-table" class="block mb-2 text-sm font-medium">Braille table</label>
	<select
		id="braille-table"
		bind:value={selectedTable}
		onchange={onTableChange}
		disabled={tableDisabled}
		aria-describedby="braille-table-help"
		class="block w-full text-sm bg-gray-50 dark:bg-gray-950 rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 disabled:opacity-50"
	>
		{#each tables as table (table.value)}
			<option value={table.value}>{table.label}</option>
		{/each}
	</select>
	<p id="braille-table-help" class="mt-1 text-sm text-gray-500 dark:text-gray-300">
		Used for translation between braille and LaTeX.
	</p>
	{#if loadError}
		<p class="mt-1 text-sm text-red-500" role="alert">
			Couldn't load the document: {loadError}
		</p>
	{/if}

	<label for="lines-are-paragraphs" class="mt-4 flex items-center gap-2 text-sm font-medium">
		<input
			id="lines-are-paragraphs"
			type="checkbox"
			checked={linesAreParagraphs}
			onchange={onLinesAreParagraphsChange}
			disabled={tableDisabled}
			aria-describedby="lines-are-paragraphs-help"
			class="h-4 w-4"
		/>
		Treat each braille line as a paragraph
	</label>
	<p id="lines-are-paragraphs-help" class="mt-1 text-sm text-gray-500 dark:text-gray-300">
		Off: a blank line starts a new paragraph. On: every line is its own paragraph.
	</p>

	<label for="show-sync-issues" class="mt-4 flex items-center gap-2 text-sm font-medium">
		<input id="show-sync-issues" type="checkbox" bind:checked={showSyncIssues} class="h-4 w-4" />
		Show sync issues even when there are none
	</label>

	<h3 class="text-lg font-medium mt-6 mb-2">Privacy and usage logging</h3>
	<div class="space-y-2 text-sm text-gray-600 dark:text-gray-300">
		<p>
			To learn what to improve, brailletools can log how it is used: a random number stored in this
			browser, how many times you visit, and rough categories such as how many braille cells a photo
			had, which file formats you opened or saved, whether you saved the result, and how long your
			document is and whether it has math (Nemeth). It never logs your documents, photos, file
			names, or your address, and the random number is not linked to the feedback survey or to you.
		</p>
		{#if telemetry.browserAsksNotToTrack}
			<p>Your browser asks websites not to track you, so nothing is logged.</p>
		{/if}
	</div>
	<label for="usage-logging" class="mt-3 flex items-center gap-2 text-sm font-medium">
		<input
			id="usage-logging"
			type="checkbox"
			bind:checked={logging}
			onchange={() => telemetry.setEnabled(logging)}
			disabled={telemetry.browserAsksNotToTrack}
			class="h-4 w-4"
		/>
		Log anonymous usage categories
	</label>
	<button
		type="button"
		id="reset-log-id"
		onclick={() => {
			telemetry.resetId();
			idResetMessage = 'The random number was replaced. New use will not be linked to the old.';
		}}
		class="mt-3 px-3 py-1 text-sm rounded border border-gray-300 bg-gray-50 text-gray-900 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:hover:bg-gray-800"
	>
		Reset the random number
	</button>
	<p class="mt-1 text-sm text-gray-600 dark:text-gray-300" role="status" aria-live="polite">
		{idResetMessage}
	</p>

	<h3 class="text-lg font-medium mt-6 mb-2">Reading photos (OCR)</h3>
	<div class="space-y-2 text-sm text-gray-600 dark:text-gray-300">
		<p>
			Take photos with the page upright, ideally with the light coming from the top (so shadows are
			below dots). If OCR returns nonsense, try turning the photo, or check the lighting direction.
		</p>
		<p id="side-help">
			A double-sided page is read from the front, the side facing the camera. The same photo can
			also be used to read the other side.
		</p>
	</div>

	<h3 class="text-lg font-medium mt-6 mb-2">Math that can’t be translated</h3>
	<div class="space-y-2 text-sm text-gray-600 dark:text-gray-300">
		<p>
			If part of a Nemeth expression isn’t understood, the LaTeX or Markdown side marks it with a
			question mark in square brackets:
		</p>
		<ul class="list-disc list-inside space-y-1">
			<li>
				<code>[?156]</code>: a braille cell that wasn’t understood (the dot numbers will match the
				specific braille code). A character that isn’t braille shows its Unicode code instead, such
				as <code>[?U+0001]</code>.
			</li>
			<li>
				<code>[?]</code>: anything else that is wrong, such as a fraction that isn’t closed.
			</li>
		</ul>
		<p>
			You can still edit the rest of an expression holding a cell mark such as <code>[?156]</code>:
			the cell is kept in the braille. With a <code>[?]</code> or <code>[?U+…]</code> mark, correct the
			braille instead; edits on the LaTeX or Markdown side don’t change it while the mark remains.
		</p>
	</div>

	<h3 class="text-lg font-medium mt-6 mb-2">BRF and BRL files</h3>
	<p class="text-sm text-gray-600 dark:text-gray-300">
		See the
		<a
			href="https://github.com/brailletools/braille-bridge"
			class="font-medium text-blue-600 underline dark:text-blue-400 hover:no-underline"
			>BRF/BRL syntax requirements</a
		>.
	</p>

	<h3 class="text-lg font-medium mt-6 mb-2">NVDA setup</h3>
	<ol class="list-decimal list-inside space-y-2 text-sm text-gray-600 dark:text-gray-300">
		<li>Open the NVDA menu → Preferences → Settings → Braille.</li>
		<li>
			Set <strong>Input table</strong> to "English North American Braille Computer Code (NABCC) (en-nabcc.utb)".
		</li>
		<li>Set <strong>Output table</strong> to the same table.</li>
	</ol>

	<form method="dialog" class="mt-6 flex justify-end">
		<button
			class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 dark:bg-blue-800 dark:hover:bg-blue-900"
		>
			Close
		</button>
	</form>
</dialog>
