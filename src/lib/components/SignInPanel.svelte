<script lang="ts">
	import type { Snippet } from 'svelte';
	let { action, feedback }: { action: Snippet; feedback?: Snippet } = $props();
</script>
<div class="login-card">
	<span class="brand-mark" aria-hidden="true">M</span>
	<h1>Sign in to Managr</h1>
	<p>Use your approved company Google account to open the workspace.</p>
	{@render action()}
	{@render feedback?.()}
</div>
