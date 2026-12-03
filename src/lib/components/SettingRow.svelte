<script lang="ts">
	import type { Snippet } from 'svelte';
	let { label, description, children }: { label: string; description?: string; children: Snippet } = $props();
</script>
<div class="setting-row"><div><strong>{label}</strong>{#if description}<p>{description}</p>{/if}</div>{@render children()}</div>
