<script lang="ts">
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import { deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { tick } from 'svelte';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import IssueProperties from '#lib/features/issues/IssueProperties.svelte';
	import { newIssueDraft, type IssueDraft } from '#lib/features/issues/issue-draft.ts';
	import { getWorkspaceCommands } from '#lib/features/issues/commands.ts';
	import IssueFields from '#lib/features/issues/IssueFields.svelte';
	import IssueThread from '#lib/features/issues/IssueThread.svelte';
	import IssueRelations from '#lib/features/issues/IssueRelations.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import { issueKey } from '#lib/features/issues/issue.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let editing = $state(false);
	const commands = getWorkspaceCommands();
	let moveDialog: HTMLDialogElement;
	let destination = $state('');
	let moveError = $state('');
	let movePending = $state(false);
	let losesProject = $derived(Boolean(data.issue.projectId && destination &&
		!data.choices.projects.find(({ id }) => id === data.issue.projectId)?.teamIds.includes(destination)));

	function openMove() {
		destination = '';
		moveError = '';
		moveDialog.showModal();
	}
	let saving = $state(false);
	let propertyError = $state('');
	let propertyNotice = $state('');
	let draft = $state(newIssueDraft());
	let field = $state<'title' | 'description'>();
	let text = $state('');
	let preview = $state(false);
	let textEditor = $state<HTMLFormElement>();
	let inlineVersion = 0;
	let fullVersion = $state(0);

	function openEdit() {
		const issue = data.issue;
		draft = newIssueDraft({
			...issue, assigneeId: issue.assigneeId ?? '', labels: issue.labels.join(', '), estimate: String(issue.estimate ?? ''),
			projectId: issue.projectId ?? '', milestoneId: issue.milestoneId ?? '', cycleId: issue.cycleId ?? ''
		});
		fullVersion = issue.version;
		field = undefined;
		propertyError = '';
		editing = true;
	}

	async function openInline(property: 'title' | 'description') {
		text = data.issue[property];
		inlineVersion = data.issue.version;
		propertyError = '';
		preview = false;
		field = property;
		await tick();
		textEditor?.querySelector<HTMLElement>('input, textarea')?.focus();
	}

	async function saveProperty(property: keyof IssueDraft, value: string, version = data.issue.version) {
		if (saving) return false;
		saving = true;
		propertyError = '';
		propertyNotice = '';
		const body = new FormData();
		body.set('version', String(version));
		body.set('property', property);
		body.set('value', value);
		try {
			const response = await fetch(`/issues/${data.issue.id}?/property`, { method: 'POST', body, headers: { accept: 'application/json', 'x-sveltekit-action': 'true' } });
			const result = deserialize(await response.text());
			if (result.type === 'redirect') { window.location.assign(result.location); return false; }
			if (result.type === 'failure') {
				if (result.status === 409) {
					await invalidateAll();
					inlineVersion = data.issue.version;
				}
				throw new Error(typeof result.data?.message === 'string' ? result.data.message : 'The change could not be saved.');
			}
			if (result.type !== 'success') throw new Error('The change could not be saved.');
			await invalidateAll();
			propertyNotice = 'Issue updated.';
			return true;
		} catch (error) {
			propertyError = error instanceof Error ? error.message : 'The change could not be saved.';
			return false;
		} finally {
			saving = false;
		}
	}

	async function closeInline(property: 'title' | 'description') {
		field = undefined;
		await tick();
		document.querySelector<HTMLButtonElement>(`[data-edit-property="${property}"]`)?.focus();
	}

	function addSubIssue() {
		const issue = data.issue;
		commands.create({
			parent: { id: issue.id, title: issue.title },
			defaults: {
				teamId: issue.teamId, projectId: issue.projectId ?? '', milestoneId: issue.milestoneId ?? '',
				cycleId: data.choices.activeCycles.some(({ id }) => id === issue.cycleId) ? issue.cycleId ?? '' : ''
			}
		});
	}
	const prStates = { open: 'Open', in_review: 'In review', closed: 'Closed', merged: 'Merged' };
	let archiveDialog: HTMLDialogElement;
</script>

<svelte:window onkeydown={(event) => {
	if (event.key === 'Escape' && field && !saving && textEditor?.contains(document.activeElement)) void closeInline(field);
}} />
<svelte:head><title>{issueKey(data.issue)} · Managr</title></svelte:head>

<header class="view-header detail-header">
	<div class="detail-crumb"><a href="/issues">Issues</a><span>›</span><span>{issueKey(data.issue)}</span><span>›</span><a href={`/issues?team=${data.issue.teamId}`}>{data.issue.teamName}</a></div>
	<div class="view-actions">
		{#if !editing && data.choices.teams.length > 1}<button class="button secondary quiet-action" disabled={saving} onclick={openMove}>Move to team</button>{/if}
		<button class="button secondary quiet-action" onclick={() => archiveDialog.showModal()}>Archive</button>
		{#if !editing}<button class="button secondary quiet-action" onclick={openEdit} disabled={saving}>Edit issue</button>{/if}
	</div>
</header>

<div class="workspace-content detail-content">
	<FormFeedback message={propertyError || form?.message} />
	<FormFeedback message={propertyNotice} kind="status" />
	{#if editing}
		<form method="POST" action="?/update" class="form-stack surface" use:enhance={() => {
			saving = true;
			return async ({ result, update }) => {
				try { await update({ reset: false }); if (result.type === 'success') editing = false;
					else if (result.type === 'failure' && result.status === 409) { await invalidateAll(); fullVersion = data.issue.version; } }
				finally { saving = false; }
			};
		}}>
			<input type="hidden" name="version" value={fullVersion} />
			<IssueFields bind:draft choices={data.choices} formerAssignee={data.issue.assigneeName} formerCycle={data.issue.cycleNumber} />
			<div class="form-actions"><button type="button" class="button secondary" onclick={() => (editing = false)}>Cancel</button><button class="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
		</form>
	{:else}
		<div class="detail-layout">
			<section class="surface issue-body issue-description">
				{#snippet inlineEditor(property: 'title' | 'description')}
					<form class="form-stack inline-text-editor" bind:this={textEditor} onsubmit={async (event) => {
						event.preventDefault();
						if (await saveProperty(property, text, inlineVersion)) await closeInline(property);
					}}>
						{#if property === 'title'}
							<label>Title<input bind:value={text} required maxlength="160" disabled={saving} /></label>
						{:else}
							<div class="field-heading">
								<label for="inline-description">Description</label>
								<button type="button" class="text-button" onclick={() => (preview = !preview)}>{preview ? 'Edit Markdown' : 'Preview'}</button>
							</div>
							<textarea id="inline-description" bind:value={text} rows="5" maxlength="20000" hidden={preview} disabled={saving}></textarea>
							{#if preview}<div class="markdown-preview"><Markdown {text} /></div>{/if}
						{/if}
						<div class="form-actions">
							<button type="button" class="button secondary" disabled={saving} onclick={() => closeInline(property)}>Cancel</button>
							<button class="button primary" disabled={saving}>Save {property}</button>
						</div>
					</form>
				{/snippet}
				{#if field === 'title'}{@render inlineEditor('title')}
				{:else}
					<div class="editable-heading">
						<h1>{data.issue.title}</h1>
						<IconButton label="Edit title" data-edit-property="title" disabled={saving} onclick={() => openInline('title')}><Pencil size={16} aria-hidden="true" /></IconButton>
					</div>
				{/if}
				{#if field === 'description'}{@render inlineEditor('description')}
				{:else}
					<div class="editable-description">
						{#if data.issue.description}<Markdown text={data.issue.description} />{:else}<p class="muted">No description yet.</p>{/if}
						<IconButton label="Edit description" data-edit-property="description" disabled={saving} onclick={() => openInline('description')}><Pencil size={16} aria-hidden="true" /></IconButton>
					</div>
				{/if}
			</section>
			{#key data.issue.id}<IssueProperties issue={data.issue} choices={data.choices} {saving} onsave={saveProperty} />{/key}
			<div class="issue-body issue-sections">
				{#key data.issue.id}
					<IssueRelations relations={data.relations} {addSubIssue} />
					{#if data.sources.length}
						<section class="surface">
							<h2>Requests</h2>
							{#each data.sources as source (source.id)}
								<p><a href={'/requests/' + source.id}>{source.title}</a>{#if source.sourceUrl} · <a href={source.sourceUrl} target="_blank" rel="noreferrer">Open source</a>{/if}</p>
								{#if source.reason}<p class="workflow-text">{source.reason}</p>{/if}
							{/each}
						</section>
					{/if}
					{#if data.pullRequests.length}
						<section class="surface">
							<h2>Pull requests</h2>
							{#each data.pullRequests as pull (pull.id)}
								<p><a href={pull.url} target="_blank" rel="noreferrer">{pull.repository} #{pull.number}</a> · {prStates[pull.state]}</p>
							{/each}
						</section>
					{/if}
					<IssueThread comments={data.comments} activity={data.activity} />
				{/key}
			</div>
		</div>

	{/if}
</div>

<dialog bind:this={archiveDialog} aria-labelledby="archive-title" class="modal command-modal">
	<DialogHeader id="archive-title" title="Archive {issueKey(data.issue)}?" closeLabel="Close archive confirmation" onclose={() => archiveDialog.close()} />
	<form method="POST" action="?/archive" class="form-stack" use:enhance={() => async ({ result, update }) => { if (result.type === 'failure') archiveDialog.close(); await update(); }}>
		<input type="hidden" name="version" value={data.issue.version} />
		<p>Archiving removes this issue from active work and milestone progress.</p>
		<div class="form-actions"><button class="button secondary" type="button" onclick={() => archiveDialog.close()}>Cancel</button><button class="button danger">Archive issue</button></div>
	</form>
</dialog>


<dialog bind:this={moveDialog} class="modal" aria-labelledby="move-team-title" oncancel={(event) => { if (movePending) event.preventDefault(); }}>
	<DialogHeader id="move-team-title" title="Move issue to team" closeLabel="Close team move" onclose={() => { if (!movePending) moveDialog.close(); }} />
	<form method="POST" action="?/transfer" class="form-stack" use:enhance={() => {
		movePending = true;
		moveError = '';
		return async ({ result, update }) => {
			try {
				if (result.type === 'failure') {
					moveError = typeof result.data?.message === 'string' ? result.data.message : 'The issue could not be moved.';
					if (result.status === 409) await invalidateAll();
				} else {
					await update();
					if (result.type === 'success') moveDialog.close();
				}
			} finally { movePending = false; }
		};
	}}>
		<input type="hidden" name="version" value={data.issue.version} />
		<input type="hidden" name="detachProject" value={String(losesProject)} />
		<label>Destination team<select name="teamId" bind:value={destination} required disabled={movePending}>
			<option value="">Choose a team</option>
			{#each data.choices.teams.filter(({ id }) => id !== data.issue.teamId) as team (team.id)}
				<option value={team.id}>{team.name}</option>
			{/each}
		</select></label>
		{#if destination}
			<p>The issue keeps its ID and links.{#if data.issue.cycleId} The cycle assignment will be cleared.{/if}
				{#if losesProject} The project{data.issue.milestoneId ? ' and milestone assignments' : ' assignment'} will be cleared because this team is not part of the project.{/if}</p>
		{/if}
		<FormFeedback message={moveError} />
		<div class="form-actions">
			<button type="button" class="button secondary" disabled={movePending} onclick={() => moveDialog.close()}>Cancel</button>
			<button class="button primary" disabled={!destination || movePending}>{movePending ? 'Moving…' : 'Move issue'}</button>
		</div>
	</form>
</dialog>
