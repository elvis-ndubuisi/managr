<script lang="ts">
	import Minimize2 from '@lucide/svelte/icons/minimize-2';
	import IssueComposer from '#lib/features/issues/IssueComposer.svelte';
	import { getWorkspaceCommands } from '#lib/features/issues/commands.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const commands = getWorkspaceCommands();
</script>

<svelte:head><title>New issue · Managr</title></svelte:head>

<section class="composer-page">
	<header class="view-header">
		<h1>{commands.composer.parent ? 'New sub-issue' : 'New issue'}</h1>
		<button type="button" class="button secondary" onclick={commands.collapseComposer} disabled={commands.composer.saving}><Minimize2 size={16} aria-hidden="true" /> Return to dialog</button>
	</header>
	<div class="surface">
		<IssueComposer choices={data.issueChoices} action="?/create" serverError={form?.message} />
	</div>
</section>
