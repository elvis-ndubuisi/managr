<script lang="ts">
	import ProgressUpdate from '#lib/features/updates/ProgressUpdate.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>Updates · Managr</title></svelte:head>
<header class="view-header"><h1>Updates</h1></header>
<div class="workspace-content planning-content team-home">
	{#each data.updates as item (item.record.id)}
		<ProgressUpdate {item} link />
	{:else}
		<p>No progress updates yet.</p>
	{/each}
</div>
