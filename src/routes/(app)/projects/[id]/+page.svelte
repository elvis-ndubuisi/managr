<script lang="ts">
	import Folder from '@lucide/svelte/icons/folder';
	import Plus from '@lucide/svelte/icons/plus';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import { enhance } from '$app/forms';
	import ProjectFields from '#lib/features/projects/ProjectFields.svelte';
	import { getWorkspaceCommands } from '#lib/features/issues/commands.ts';
	import { projectStatusLabels } from '#lib/features/projects/planning.ts';
	import PlanningFields from '#lib/features/projects/PlanningFields.svelte';
	import Progress from '#lib/features/projects/Progress.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import { targetDateLabel } from '#lib/features/projects/progress.ts';
	import IssueLink from '#lib/features/issues/IssueLink.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let dialog: HTMLDialogElement;
	let editor = $state<{ type: 'project' | 'milestone'; id?: string } | null>(null);
	let editingEntry = $derived(editor?.type === 'project' ? data.project : data.milestones.find(({ id }) => id === editor?.id));
	let saving = $state(false);
	const commands = getWorkspaceCommands();
	let looseIssues = $derived(data.issues.filter(({ milestoneId }) => !milestoneId));

	function openEditor(type: 'project' | 'milestone', id?: string) {
		editor = { type, id };
		dialog.showModal();
	}
</script>

<svelte:head><title>{data.project.title} · Managr</title></svelte:head>
<header class="view-header detail-header">
	<div class="detail-crumb">
		<a href="/projects">Projects</a><ChevronRight size={13} aria-hidden="true" /><span>{data.project.title}</span>
	</div>
	<div class="view-actions">
		<a class="button secondary" href={`/updates/project/${data.project.id}`}>Updates and documents</a>
		<button class="button secondary" onclick={() => commands.create()}>New issue</button>
		<button class="button secondary quiet-action" onclick={() => openEditor('project')}>Edit project</button>
		<button class="button secondary" onclick={() => openEditor('milestone')}><Plus size={15} aria-hidden="true" /> New milestone</button>
	</div>
</header>
<div class="workspace-content project-detail project-detail-layout">
	<section class="project-overview" aria-labelledby="project-title">
		<span class="project-icon"><Folder size={17} aria-hidden="true" /></span>
		<h1 id="project-title">{data.project.title}</h1>
		{#if data.teams.length > 1}
			<nav class="scope-tabs" aria-label="Project issues by team">
				<a href={`/projects/${data.project.id}`} aria-current={!data.team ? 'page' : undefined}>All teams</a>
				{#each data.teams as team (team.id)}
					<a href={`/projects/${data.project.id}?team=${team.id}`} aria-current={data.team?.id === team.id ? 'page' : undefined}>{team.name}</a>
				{/each}
			</nav>
		{/if}
		{#if data.project.description}<Markdown text={data.project.description} />{/if}
		{#if looseIssues.length}
			<section class="project-loose-issues" aria-labelledby="project-issues-heading">
				<h2 id="project-issues-heading" class="section-title">Issues without a milestone</h2>
				{#each looseIssues as issue (issue.id)}<IssueLink {issue} />{/each}
			</section>
		{/if}
	</section>
	<aside class="project-planning" aria-label="Project planning">
		<section class="surface" aria-labelledby="project-progress-heading">
			<h2 id="project-progress-heading">Progress</h2>
			<dl class="planning-properties">
				<div><dt>Status</dt><dd>{projectStatusLabels[data.project.status]}</dd></div>
				<div><dt>Lead team</dt><dd>{data.project.leadTeamName}</dd></div>
				{#if data.project.leadName}<div><dt>Project lead</dt><dd>{data.project.leadName}</dd></div>{/if}
				{#if data.project.startDate}<div><dt>Start date</dt><dd>{targetDateLabel(data.project.startDate)}</dd></div>{/if}
			</dl>
			{#if data.project.targetDate}<p class="target-date">Target {targetDateLabel(data.project.targetDate)}</p>{/if}
			<Progress {...data.project} />
		</section>
		<section class="surface" aria-labelledby="milestones-heading">
			<h2 id="milestones-heading">Milestones</h2>
			{#if data.milestones.length === 0}<p class="muted">No milestones yet.</p>{/if}
			<div class="milestone-list">
				{#each data.milestones as milestone (milestone.id)}
					<article class="milestone" id={`milestone-${milestone.id}`}>
						<div class="milestone-heading">
							<div><h3>{milestone.title}</h3>{#if milestone.targetDate}<span class="target-date">{targetDateLabel(milestone.targetDate)}</span>{/if}</div>
							<button class="button secondary quiet-action" onclick={() => openEditor('milestone', milestone.id)}>Edit<span class="visually-hidden"> milestone {milestone.title}</span></button>
						</div>
						{#if milestone.description}<Markdown text={milestone.description} />{/if}
						<Progress {...milestone} />
						{#each data.issues.filter(({ milestoneId }) => milestoneId === milestone.id) as issue (issue.id)}
							<IssueLink {issue} />
						{/each}
					</article>
				{/each}
			</div>
		</section>
	</aside>
</div>

<dialog bind:this={dialog} class="modal" aria-labelledby="planning-dialog-title" onclose={() => (editor = null)}>
	{#if editor}
		<DialogHeader id="planning-dialog-title" title={editor.type === 'project' ? 'Edit project' : editor.id ? 'Edit milestone' : 'New milestone'} closeLabel="Close editor" onclose={() => dialog.close()} />
		<form method="POST" action={editor.type === 'project' ? '?/update' : '?/milestone'} class="form-stack" use:enhance={() => {
			saving = true;
			return async ({ result, update }) => {
				try { await update({ reset: false }); if (result.type === 'success') dialog.close(); } finally { saving = false; }
			};
		}}>
			{#if editor.id}<input type="hidden" name="id" value={editor.id} />{/if}
			{#if editor.type === 'project'}
				{#key data.project.id}<ProjectFields entry={data.project} {...data.choices} participants={data.teams} />{/key}
			{:else}
				<PlanningFields entry={editingEntry} />
			{/if}
			<FormFeedback message={form?.message} />
			<div class="form-actions"><button class="button secondary" type="button" onclick={() => dialog.close()}>Cancel</button><button class="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></div>
		</form>
	{/if}
</dialog>
