<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';
	import IconButton from './IconButton.svelte';
	let { id, title, closeLabel, onclose, actions }: { id: string; title: string; closeLabel: string; onclose: () => void; actions?: Snippet } = $props();
</script>
<div class="modal-header">
	<h2 {id}>{title}</h2>
	<div class="view-actions">{@render actions?.()}<IconButton label={closeLabel} onclick={onclose}><X size={17} aria-hidden="true" /></IconButton></div>
</div>
