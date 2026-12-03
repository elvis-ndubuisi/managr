<script lang="ts">
	import Inbox from '#lib/components/icons/Inbox.svelte';
	import type { Snippet } from 'svelte';
	let { title, description, children }: { title: string; description?: string; children?: Snippet } = $props();
</script>

<div class="empty-state">
	<span class="empty-symbol"><Inbox size={21} aria-hidden="true" /></span>
	<h2>{title}</h2>
	{#if description}<p>{description}</p>{/if}
	{@render children?.()}
</div>
