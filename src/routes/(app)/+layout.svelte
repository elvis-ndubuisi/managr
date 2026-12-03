<script lang="ts">
	import { afterNavigate, goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Maximize2 from '@lucide/svelte/icons/maximize-2';
	import X from '@lucide/svelte/icons/x';
	import { onMount, tick } from 'svelte';
	import CommandList from '#lib/components/CommandList.svelte';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import WorkspaceNav from '#lib/components/WorkspaceNav.svelte';
	import IssueComposer from '#lib/features/issues/IssueComposer.svelte';
	import { setWorkspaceCommands } from '#lib/features/issues/commands.ts';
	import { newIssueDraft, resetIssueDraft, type ComposerOptions, type IssueComposerState } from '#lib/features/issues/issue-draft.ts';
	import { readOfflineState, rememberIssue, startOfflineSync } from '#lib/features/sync/local.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	const standalone = '/issues/new';
	const destinations: Record<string, string> = {
		'Open list view': '/issues', 'Open board view': '/issues?view=board', 'Open my issues': '/issues?scope=mine',
		'Open active issues': '/issues?scope=active', 'Open backlog': '/issues?scope=backlog',
		'Open teams': '/teams', 'Open roadmap': '/roadmap', 'Open saved views': '/views', 'Open projects': '/projects', 'Open cycles': '/cycles'
	};
	const composer = $state<IssueComposerState>({
		draft: newIssueDraft(), children: [], editingChild: null, defaults: {}, parent: undefined,
		returnTo: '/issues', createMore: false, saving: false
	});
	let commandList: CommandList;
	let commandsDialog: HTMLDialogElement;
	let createDialog: HTMLDialogElement;
	let modalOpen = $state(false);
	let savedIssue = $state('');
	let ready = $state(false);
	onMount(() => {
		ready = true;
		return startOfflineSync({ workspaceId: data.workspace.id, memberId: data.member.id }, () => { void invalidateAll(); });
	});
	$effect(() => {
		if (page.route.id !== '/(app)/issues/[id]' || !page.data.issue) return;
		const identity = { workspaceId: data.workspace.id, memberId: data.member.id };
		const { issue, comments, activity, relations } = page.data;
		void readOfflineState().then((state) => state ? rememberIssue(identity, { issue, comments, activity, related: relations.related }) : undefined).catch(() => {});
	});
	afterNavigate(({ from }) => { if (from) savedIssue = ''; });

	function openCommands() {
		if (document.querySelector('dialog[open]')) return;
		commandsDialog.showModal();
		commandList.focusSearch();
	}

	async function showComposer() {
		modalOpen = true;
		await tick();
		createDialog.showModal();
		createDialog.querySelector<HTMLInputElement>('[name="title"]')?.focus();
	}

	async function openCreate(options: ComposerOptions = {}) {
		if (commandsDialog.open) commandsDialog.close();
		if (page.url.pathname === standalone) {
			document.querySelector<HTMLInputElement>('.issue-composer [name="title"]')?.focus();
			return;
		}
		if (document.querySelector('dialog[open]')) return;
		const scope = page.url.pathname === '/issues' ? page.url.searchParams.get('scope') : null;
		const project = page.url.pathname.startsWith('/projects/') ? data.issueChoices.projects.find(({ id }) => id === page.params.id) : undefined;
		const issueContext = page.data.filters as { team?: string; cycle?: string } | undefined;
		const selected = page.url.searchParams.get('team') ?? issueContext?.team ?? (page.route.id === '/(app)/teams/[id]' ? page.params.id : null);
		const selectedTeam = data.issueChoices.teams.find(({ id }) => id === selected && (!project || project.teamIds.includes(id)));
		const teamId = selectedTeam?.id ?? project?.leadTeamId ?? data.issueChoices.teams.find(({ isDefault }) => isDefault)?.id;
		composer.defaults = {
			teamId: teamId ?? '',
			cycleId: data.issueChoices.activeCycles.find((cycle) => cycle.id === issueContext?.cycle && cycle.teamId === teamId)?.id ?? '',
			...(project ? { projectId: project.id } : {}),
			...(scope === 'mine' ? { assigneeId: data.member.id } : {}),
			...(scope === 'active' ? { status: 'todo' as const } : {}),
			...options.defaults
		};
		composer.parent = options.parent;
		composer.createMore = false;
		composer.returnTo = page.url.pathname + page.url.search + page.url.hash;
		resetIssueDraft(composer);
		await showComposer();
	}

	function closeModal() {
		createDialog.close();
		modalOpen = false;
	}

	function dismissComposer() {
		if (composer.saving) return;
		closeModal();
		if (page.url.pathname === standalone) void goto(composer.returnTo);
		composer.defaults = {};
		composer.parent = undefined;
		composer.createMore = false;
		resetIssueDraft(composer);
	}

	async function expandComposer() {
		if (composer.saving) return;
		closeModal();
		await goto(standalone);
		document.querySelector<HTMLInputElement>('.issue-composer [name="title"]')?.focus();
	}

	async function collapseComposer() {
		if (composer.saving) return;
		await goto(composer.returnTo);
		await showComposer();
	}

	async function issueSaved(id: string, keepOpen: boolean) {
		resetIssueDraft(composer);
		if (!keepOpen) {
			closeModal();
			composer.defaults = {};
			composer.parent = undefined;
			if (page.url.pathname === standalone) await goto(composer.returnTo, { invalidateAll: true });
			else await invalidateAll();
		} else {
			await invalidateAll();
		}
		savedIssue = id;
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
		if (!document.querySelector('dialog[open]')) {
			event.preventDefault();
			void openCreate();
		}
	}

	setWorkspaceCommands({ open: openCommands, create: openCreate, composer, dismissComposer, collapseComposer, issueSaved });
</script>

<svelte:window onkeydown={keyboard} />
<a href="#workspace-content" class="skip-link">Skip to content</a>
<div class="workspace-shell" data-interactive={ready ? '' : undefined}>
	<WorkspaceNav admin={data.canAdmin} teams={data.issueChoices.teams.filter((team) => team.isDefault || data.joined.includes(team.id))} workspace={data.workspace.name} member={data.member.name} commands={openCommands} create={() => openCreate()} />
	<main id="workspace-content" class="workspace-main" tabindex="-1">
		{@render children()}
	</main>
</div>

<dialog bind:this={commandsDialog} aria-labelledby="commands-title" class="modal command-modal">
	<DialogHeader id="commands-title" title="Commands" closeLabel="Close commands" onclose={() => commandsDialog.close()} />
	<CommandList bind:this={commandList} onselect={(name) => {
		if (name === 'New issue') { void openCreate(); return; }
		commandsDialog.close();
		if (destinations[name]) void goto(destinations[name]);
	}} />
</dialog>

<dialog bind:this={createDialog} aria-labelledby="new-issue-title" class="modal issue-composer-dialog" oncancel={(event) => {
	event.preventDefault();
	dismissComposer();
}}>
	{#if modalOpen}
		<DialogHeader id="new-issue-title" title={composer.parent ? 'New sub-issue' : 'New issue'} closeLabel="Close new issue" onclose={dismissComposer}>
			{#snippet actions()}
				<IconButton label="Expand composer" onclick={expandComposer} disabled={composer.saving}><Maximize2 size={16} aria-hidden="true" /></IconButton>
			{/snippet}
		</DialogHeader>
		<IssueComposer choices={data.issueChoices} />
	{/if}
</dialog>

{#if savedIssue}
	<div class="creation-toast">
		<span role="status">Issue created.</span>
		<a href={`/issues/${savedIssue}`}>Open issue</a>
		<IconButton label="Dismiss confirmation" onclick={() => (savedIssue = '')}><X size={16} aria-hidden="true" /></IconButton>
	</div>
{/if}
