<script lang="ts">
	let { text }: { text: string } = $props();
	let lines = $derived(text.replace(/\r\n/g, '\n').split('\n'));

	function inline(line: string) {
		return line.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g);
	}
</script>

{#snippet formatted(line: string)}
	{#each inline(line) as part}
		{#if part.startsWith('`') && part.endsWith('`') && part.length > 2}<code>{part.slice(1, -1)}</code>
		{:else if part.startsWith('**') && part.endsWith('**') && part.length > 4}<strong>{part.slice(2, -2)}</strong>
		{:else if part.startsWith('*') && part.endsWith('*') && part.length > 2}<em>{part.slice(1, -1)}</em>
		{:else if part.startsWith('[') && /\]\(https?:\/\/[^\s)]+\)$/.test(part)}
			{@const separator = part.indexOf('](')}<a href={part.slice(separator + 2, -1)}>{part.slice(1, separator)}</a>
		{:else}{part}{/if}
	{/each}
{/snippet}

<div class="markdown">
	{#each lines as line}
		{#if /^#{1,6} /.test(line)}<h3>{@render formatted(line.replace(/^#{1,6} /, ''))}</h3>
		{:else if /^[-*] /.test(line)}<p class="markdown-bullet">• {@render formatted(line.slice(2))}</p>
		{:else if line.trim()}<p>{@render formatted(line)}</p>
		{/if}
	{/each}
</div>
