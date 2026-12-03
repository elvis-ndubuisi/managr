<script lang="ts">
	import { enhance } from '$app/forms';
	import Columns3 from '@lucide/svelte/icons/columns-3';
	import List from '@lucide/svelte/icons/list';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import { savedViewHref } from '#lib/features/issues/issue-view.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Saved Views · Managr</title></svelte:head>
<header class="view-header"><h1>Saved Views</h1></header>
<div class="workspace-content">
	<FormFeedback message={form?.message} />
	{#if data.views.length}
		<ul class="saved-view-page">
			{#each data.views as view (view.id)}
				<li>
					<a href={savedViewHref(view.id)}>
						{#if view.view === 'board'}<Columns3 size={16} aria-hidden="true" />{:else}<List size={16} aria-hidden="true" />{/if}
						{view.title}
					</a>
					<span class="tag">{view.visibility}</span>
					{#if view.ownerId === data.memberId || data.canAdmin}<form method="POST" action="?/remove" use:enhance>
						<input type="hidden" name="id" value={view.id} />
						<IconButton type="submit" label={`Delete saved view ${view.title}`}><Trash2 size={16} aria-hidden="true" /></IconButton>
					</form>{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<EmptyState title="No saved views" description="Save your current filters and layout from the issues toolbar.">
			<a class="button secondary" href="/issues">Open issues</a>
		</EmptyState>
	{/if}
</div>
