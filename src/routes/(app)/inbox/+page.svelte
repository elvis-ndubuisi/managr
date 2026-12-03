<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const labels = { assignment: 'Assigned to you', reply: 'Reply to your comment', request_decision: 'Request decision' };
</script>

<svelte:head><title>Inbox · Managr</title></svelte:head>
<header class="view-header"><h1>Inbox</h1></header>
<section class="workspace-content planning-content team-home">
	{#each data.items as item (item.id)}
		<form method="POST" action="?/open" use:enhance>
			<button class="workflow-row" class:unread={!item.read} name="id" value={item.id}>
				<strong>{item.issueTitle ?? item.requestTitle}</strong><span>{labels[item.kind]}</span><span>{item.read ? 'Read' : 'Unread'}</span>
			</button>
		</form>
	{:else}
		<p>You’re all caught up.</p>
	{/each}
</section>
