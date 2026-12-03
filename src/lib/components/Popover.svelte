<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import ChevronDown from '#lib/components/icons/ChevronDown.svelte';
	let { label, trigger, children, align = 'start' }: {
		label: string;
		trigger?: Snippet;
		children: Snippet<[() => void]>;
		align?: 'start' | 'end';
	} = $props();
	const id = $props.id();
	let open = $state(false);
	let root: HTMLDivElement;
	let button: HTMLButtonElement;
	let panel = $state<HTMLDivElement>();

	function close(restoreFocus = true) {
		open = false;
		if (restoreFocus) button.focus();
	}

	async function toggle() {
		if (open) { close(); return; }
		open = true;
		await tick();
		panel?.querySelector<HTMLElement>('[data-popover-focus], input:not([type=hidden]), select, button')?.focus();
	}

	function keyboard(event: KeyboardEvent) {
		if (!open || event.key !== 'Escape' || event.defaultPrevented) return;
		const focused = document.activeElement;
		const restoreFocus = focused === document.body || root.contains(focused);
		if (restoreFocus) event.preventDefault();
		close(restoreFocus);
	}
</script>

<svelte:window onpointerdown={(event) => { if (open && event.target instanceof Node && !root.contains(event.target)) close(false); }} onkeydown={keyboard} />
<div class="popover" bind:this={root}>
	<button bind:this={button} class="button secondary popover-trigger" type="button" aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined} onclick={toggle}>
		{#if trigger}{@render trigger()}{:else}{label}{/if}
		<ChevronDown size={13} aria-hidden="true" />
	</button>
	{#if open}
		<div class="popover-panel" class:align-end={align === 'end'} id={id} bind:this={panel}>
			{@render children(close)}
		</div>
	{/if}
</div>
