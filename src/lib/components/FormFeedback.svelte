<script lang="ts">
	let { message, kind = 'error' }: { message?: string; kind?: 'error' | 'status' } = $props();
</script>

{#if message}
	<p class={kind === 'error' ? 'form-error' : 'action-notice'} role={kind === 'error' ? 'alert' : 'status'}>{message}</p>
{/if}
