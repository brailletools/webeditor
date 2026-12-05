<script>
	// An invitation to the feedback survey. A native <dialog> opened with showModal(), like the
	// Settings dialog: it is easy to see, focus moves into it and is contained, Escape closes it,
	// and focus goes back to where it was afterwards.
	// Closing it any way other than opening the survey (the "Not now" button or Escape, or being
	// left alone for `ignoreAfterSeconds`) only closes it; it may be offered again later.
	import { FEEDBACK_SURVEY_URL } from './config.js';

	/**
	 * @type {{open?: boolean, onLater: () => void, onSurvey: () => void, onNever: () => void,
	 *   ignoreAfterSeconds?: number | null}}
	 */
	let { open = false, onLater, onSurvey, onNever, ignoreAfterSeconds = null } = $props();

	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});

	// Left alone for a while: close it. Any key, click or focus change inside it counts as a sign
	// that someone is reading it, and starts the wait again.
	$effect(() => {
		if (!open || !dialog || !ignoreAfterSeconds) return;
		const node = dialog;
		/** @type {ReturnType<typeof setTimeout>} */
		let timer;
		const restart = () => {
			clearTimeout(timer);
			timer = setTimeout(onLater, ignoreAfterSeconds * 1000);
		};
		restart();
		const events = ['keydown', 'pointerdown', 'focusin'];
		for (const type of events) node.addEventListener(type, restart);
		return () => {
			clearTimeout(timer);
			for (const type of events) node.removeEventListener(type, restart);
		};
	});
</script>

<dialog
	bind:this={dialog}
	id="feedback-dialog"
	aria-labelledby="feedback-title"
	oncancel={(event) => {
		// Escape: the page closes the dialog (by setting `open` to false), so the browser's own
		// close, whose event arrives late, can never undo a dialog that was just opened again.
		event.preventDefault();
		onLater();
	}}
	class="m-auto w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg border border-gray-300 bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/60 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
>
	<h2 id="feedback-title" class="text-2xl mb-4">Tell us how you use brailletools</h2>
	<p class="text-sm">Please tell us about your use of brailletools so we can improve it.</p>
	<div class="mt-6 flex flex-wrap items-center justify-end gap-3">
		<!-- The address is used exactly as written: no id or any other value is added to it. -->
		<a
			id="feedback-link"
			href={FEEDBACK_SURVEY_URL}
			target="_blank"
			rel="noopener noreferrer"
			onclick={onSurvey}
			class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 dark:bg-blue-800 dark:hover:bg-blue-900"
			>Open the survey (new tab)</a
		>
		<button
			type="button"
			onclick={onLater}
			class="px-4 py-2 rounded border border-gray-300 bg-gray-50 text-gray-900 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:hover:bg-gray-800"
		>
			Not now
		</button>
		<button
			type="button"
			onclick={onNever}
			class="px-4 py-2 rounded border border-gray-300 bg-gray-50 text-gray-900 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:hover:bg-gray-800"
		>
			Don't ask again
		</button>
	</div>
</dialog>
