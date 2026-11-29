<script>
	// Settings popup. A native <dialog> opened with showModal() gives the accessible
	// behaviour for free: focus moves in and is contained, Escape closes it, the rest of
	// the page is inert, and focus returns to the Settings button afterwards.
	// The button itself is never disabled: the instructions must stay reachable even
	// while the settings can't be changed (e.g. if liblouis fails to start).
	// The photo correction buttons on the page point their aria-describedby at the
	// paragraphs here, which screen readers announce even while the dialog is closed.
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

	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();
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
		Show sync issues (debugging)
	</label>

	<h3 class="text-lg font-medium mt-6 mb-2">Reading photos (OCR)</h3>
	<div class="space-y-2 text-sm text-gray-600 dark:text-gray-300">
		<p>
			Take photos with the page upright, ideally with the light coming from the top (so shadows are below dots).
			If OCR returns nonsense, try turning the photo, or check the lighting direction.
		</p>
		<p id="side-help">
			A double-sided page is read from the front, the side facing the camera. The same photo can
			also be used to read the other side.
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
