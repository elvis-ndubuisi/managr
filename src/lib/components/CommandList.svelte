<script lang="ts">
	import ArrowUpRight from '#lib/components/icons/ArrowUpRight.svelte';
	import Search1 from '#lib/components/icons/Search1.svelte';
	import EmptyState from './EmptyState.svelte';
	let { onselect }: { onselect: (name: string) => void } = $props();
	const commands = [
		'New issue', 'Open list view', 'Open board view', 'Open my issues', 'Open active issues',
		'Open backlog', 'Open teams', 'Open roadmap', 'Open saved views', 'Open projects', 'Open cycles'
	];
	let query = $state('');
	let matches = $derived(commands.filter((name) => name.toLowerCase().includes(query.trim().toLowerCase())));
	let input: HTMLInputElement;
	let results: HTMLDivElement | undefined;

	export function focusSearch() {
		query = '';
		input.focus();
	}

	function keyboard(event: KeyboardEvent) {
		if (event.key === 'Enter' && event.target === input && matches[0]) {
			event.preventDefault();
			onselect(matches[0]);
		}
		if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
		const buttons = [...(results?.querySelectorAll('button') ?? [])];
		const current = buttons.findIndex((button) => button === document.activeElement);
		const next = current + (event.key === 'ArrowDown' ? 1 : -1);
		event.preventDefault();
		if (next < 0) input.focus();
		else buttons[Math.min(next, buttons.length - 1)]?.focus();
	}
</script>

<div class="command-list">
	<div class="command-search">
		<Search1 size={17} aria-hidden="true" />
		<input type="search" bind:this={input} bind:value={query} aria-label="Find a command" placeholder="Find a command…" onkeydown={keyboard} />
	</div>
	<div class="command-results" bind:this={results}>
		{#each matches as name (name)}
			<button type="button" onclick={() => onselect(name)} onkeydown={keyboard}><span>{name}</span>{#if name === 'New issue'}<kbd aria-hidden="true">C</kbd>{:else}<ArrowUpRight size={15} aria-hidden="true" />{/if}</button>
		{:else}<EmptyState title="No matching commands" />{/each}
	</div>
</div>
