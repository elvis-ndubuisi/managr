<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';
	let { label, children, class: className = '', ...attributes }: HTMLButtonAttributes & { label: string; children: Snippet } = $props();
</script>

<button type="button" class={`icon-button ${className}`} aria-label={label} title={label} {...attributes}>
	{@render children()}
</button>
