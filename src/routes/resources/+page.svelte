<script>
	import { base } from '$app/paths';

	/** Other tools and references for working with braille and math. Add new entries here. */
	const resources = [
		{
			name: 'Braille Math Input bookmarklet',
			url: 'https://brichwin.pages.iu.edu/bookmarklets/braille-math-input/',
			description:
				'A browser bookmarklet from Indiana University for typing math in braille on web pages.',
			extra: {
				name: 'Demo video: using it in Canvas',
				url: 'https://iu.mediaspace.kaltura.com/media/t/1_u7zfo76y'
			}
		},
		{
			name: 'MathJax accessibility extensions: speech and braille',
			url: 'https://docs.mathjax.org/en/v4.0/basic/a11y-extensions.html#speech-braille-support',
			description:
				'MathJax version 4 can produce braille, as well as speech, for the math it displays on web pages.'
		},
		{
			name: 'Lake Pines Braille',
			url: 'https://www.lakepinesbraille.com/',
			description: 'Braille transcription services.'
		}
	];
</script>

<svelte:head>
	<title>Resources · Braille web editor</title>
</svelte:head>

<div class="flex flex-row justify-center min-h-screen dark:bg-gray-900">
	<main class="flex-initial w-300 m-5">
		<div
			class="p-6 border border-gray-100 rounded-lg shadow-lg dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
		>
			<p class="mb-4 text-sm">
				<a
					href="{base}/"
					class="font-medium text-blue-600 underline dark:text-blue-400 hover:no-underline"
					>Back to the editor</a
				>
			</p>
			<h1 class="text-3xl mb-4">Resources</h1>
			<p class="mb-4">Other tools and references for working with braille and math.</p>
			<ul class="list-disc pl-6 space-y-3">
				{#each resources as resource (resource.url)}
					<li>
						<a
							href={resource.url}
							class="font-medium text-blue-600 underline dark:text-blue-400 hover:no-underline"
							>{resource.name}</a
						>: {resource.description}
						{#if resource.extra}
							<a
								href={resource.extra.url}
								class="font-medium text-blue-600 underline dark:text-blue-400 hover:no-underline"
								>{resource.extra.name}</a
							>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	</main>
</div>
