<script lang="ts">
	let { onselect }: { onselect: (name: string) => void } = $props();
	const commands = ['New issue','Open list view','Open board view','Open projects','Open cycles'];
	let query = $state('');
	let matches = $derived(commands.filter((name) => name.toLowerCase().includes(query.trim().toLowerCase())));
	let input: HTMLInputElement;
	export function focusSearch() { query = ''; input.focus(); }
</script>
<div class="command-list">
	<input type="search" bind:this={input} bind:value={query} aria-label="Find a command" placeholder="Find a command…" onkeydown={(event) => {
		if (event.key === 'Enter' && matches.length) onselect(matches[0]);
		if (event.key === 'ArrowDown') { event.preventDefault(); input.parentElement?.querySelector('button')?.focus(); }
	}}/>
	{#each matches as name}<button type="button" onclick={() => onselect(name)}>{name}{#if name === 'New issue'}<kbd aria-hidden="true">C</kbd>{/if}</button>
	{:else}<p>No matching commands</p>{/each}
</div>
