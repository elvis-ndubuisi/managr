<script lang="ts">
	import { goto } from '$app/navigation';
	import CommandList from '#lib/components/CommandList.svelte';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import WorkspaceNav from '#lib/components/WorkspaceNav.svelte';
	import { enhance } from '$app/forms';
	import { onMount, tick } from 'svelte';
	import IssueFields from '#lib/features/issues/IssueFields.svelte';
	import { setWorkspaceCommands } from '#lib/features/issues/commands.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	let commandList: CommandList;
	const destinations: Record<string,string> = { 'Open list view':'/issues', 'Open board view':'/issues?view=board', 'Open projects':'/projects', 'Open cycles':'/cycles' };
	let commandsDialog: HTMLDialogElement;
	let createDialog: HTMLDialogElement;
	let creating = $state(false);
	let createError = $state('');
	let draft = $state(0);
	let ready = $state(false);
	onMount(() => { ready = true; });

	function openCommands() {
		if (document.querySelector('dialog[open]')) return;
		commandsDialog.showModal();
		commandList.focusSearch();
	}

	async function openCreate() {
		if (commandsDialog.open) commandsDialog.close();
		await tick();
		if (document.querySelector('dialog[open]')) return;
		createDialog.showModal();
		createDialog.querySelector('input')?.focus();
	}

	function keyboard(event: KeyboardEvent) {
		if (event.repeat || event.defaultPrevented) return;
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			openCommands();
			return;
		}
		if (event.key.toLowerCase() !== 'c' || event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]')) return;
		if (!document.querySelector('dialog[open]')) { event.preventDefault(); void openCreate(); }
	}

	setWorkspaceCommands({ open: openCommands, create: openCreate });
</script>

<svelte:window onkeydown={keyboard} />
<a href="#workspace-content" class="skip-link">Skip to content</a>
<div class="workspace-shell" data-interactive={ready ? '' : undefined}>
	<WorkspaceNav workspace={data.workspace.name} member={data.member.name} commands={openCommands} create={openCreate} />
	<main id="workspace-content" class="workspace-main" tabindex="-1">
		{@render children()}
	</main>
</div>

<dialog bind:this={commandsDialog} aria-labelledby="commands-title" class="modal command-modal">
	<DialogHeader id="commands-title" title="Commands" closeLabel="Close commands" onclose={() => commandsDialog.close()} />
	<CommandList bind:this={commandList} onselect={(name) => {
		if (name === 'New issue') { void openCreate(); return; }
		commandsDialog.close();
		void goto(destinations[name]);
	}}/>
</dialog>

<dialog bind:this={createDialog} aria-labelledby="new-issue-title" class="modal">
	<DialogHeader id="new-issue-title" title="New issue" closeLabel="Close new issue" onclose={() => createDialog.close()} />
	<form method="POST" action="/issues?/create" class="form-stack" use:enhance={() => {
		creating = true;
		createError = '';
		return async ({ result, update }) => {
			try {
				if (result.type === 'failure') {
					createError = typeof result.data?.message === 'string' ? result.data.message : 'The issue could not be created.';
					return;
				}
				if (result.type === 'error') { createError = 'The issue could not be created. Try again.'; return; }
				createDialog.close();
				draft += 1;
				await update();
			} finally { creating = false; }
		};
	}}>
		{#key draft}<IssueFields choices={data.issueChoices} />{/key}
		{#if createError}<p class="form-error" role="alert">{createError}</p>{/if}
		<div class="form-actions"><button type="button" class="button secondary" onclick={() => createDialog.close()}>Cancel</button><button class="button primary" disabled={creating}>{creating ? 'Creating…' : 'Create issue'}</button></div>
	</form>
</dialog>
