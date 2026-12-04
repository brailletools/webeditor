<script>
	// An invitation to the feedback survey, offered after a finished task. Not a dialog: it takes
	// no focus and blocks nothing, and it can be dismissed. The status line is always in the
	// page so a screen reader announces the invitation when it appears.
	import { FEEDBACK_SURVEY_URL } from './config.js';

	let { visible = false, onDismiss } = $props();
</script>

<p class="sr-only" role="status" aria-live="polite">
	{visible ? 'Feedback invitation: we would like to hear how brailletools worked for you.' : ''}
</p>
{#if visible}
	<section
		aria-label="Feedback"
		class="mx-4 mb-2 flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-gray-900 dark:border-blue-800 dark:bg-gray-950 dark:text-gray-100"
	>
<<<<<<< HEAD
		<p class="flex-1">Please tell us how about your use of brailletools so we can improve it.</p>
=======
		<p class="flex-1">
			Please tell us about your use of brailletools so we can improve it.
		</p>
>>>>>>> origin/feature/usage-logging-feedback
		<!-- The address is used exactly as written: no id or any other value is added to it. -->
		<a
			href={FEEDBACK_SURVEY_URL}
			target="_blank"
			rel="noopener noreferrer"
			onclick={onDismiss}
			class="font-medium text-blue-600 underline dark:text-blue-400 hover:no-underline"
			>Open the survey (new tab)</a
		>
		<button
			type="button"
			onclick={onDismiss}
			class="px-3 py-1 rounded border border-gray-300 bg-white hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700"
		>
			No thanks
		</button>
	</section>
{/if}
