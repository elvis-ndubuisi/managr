<script lang="ts">
	import Label from '#lib/components/icons/Label.svelte';
	import ClockOutline from '#lib/components/icons/ClockOutline.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import type { IssueChoices } from '#lib/server/issues.ts';
	import { issuePriorities, issueStatuses, priorityLabels, statusLabels } from './issue';
	import type { IssueDraft } from './issue-draft';
	import StatusMark from './StatusMark.svelte';

	let {
		draft = $bindable(), choices, prefix = '', compact = false, allowTeam = false,
		formerAssignee, formerCycle
	}: {
		draft: IssueDraft;
		choices: IssueChoices;
		prefix?: string;
		compact?: boolean;
		allowTeam?: boolean;
		formerAssignee?: string | null;
		formerCycle?: number | null;
	} = $props();
	const fieldId = $props.id();
	let preview = $state(false);
	let teamId = $derived(draft.teamId || choices.teams.find(({ isDefault }) => isDefault)?.id || '');
	let teamProjects = $derived(choices.projects.filter((project) => project.teamIds.includes(teamId)));
	let activeCycle = $derived(choices.activeCycles.find((cycle) => cycle.teamId === teamId));

	function selectTeam(value: string) {
		draft.teamId = value;
		draft.cycleId = '';
		if (draft.projectId && !choices.projects.some((project) => project.id === draft.projectId && project.teamIds.includes(value))) {
			draft.projectId = '';
			draft.milestoneId = '';
		}
	}
</script>

<div class="issue-fields" class:compact>
	<label class="composer-title">
		<span class:visually-hidden={compact}>Title</span>
		<input name={prefix + 'title'} bind:value={draft.title} required maxlength="160" placeholder="Issue title" />
	</label>
	<div class="rich-field">
		<div class="field-heading">
			<label class:visually-hidden={compact} for={fieldId + '-description'}>Description</label>
			<button type="button" class="text-button" aria-pressed={preview} onclick={() => (preview = !preview)}>{preview ? 'Edit description' : 'Preview'}</button>
		</div>
		<textarea id={fieldId + '-description'} name={prefix + 'description'} bind:value={draft.description} rows={compact ? 3 : 4} maxlength="20000" hidden={preview} placeholder="Add a description…"></textarea>
		{#if preview}<div class="markdown-preview"><Markdown text={draft.description || 'No description.'} /></div>{/if}
	</div>
	<div class="field-grid composer-properties">
		{#if allowTeam}
			<div>
				<label class:visually-hidden={compact} for={fieldId + '-team'}>Team</label>
				<select id={fieldId + '-team'} name={prefix + 'teamId'} value={teamId} onchange={(event) => selectTeam(event.currentTarget.value)} required>
					{#each choices.teams as team (team.id)}<option value={team.id}>{team.name}</option>{/each}
				</select>
			</div>
		{/if}
		<div>
			<label class:visually-hidden={compact} for={fieldId + '-status'}>Status</label>
			<span class="property-choice"><StatusMark status={draft.status} />
				<select id={fieldId + '-status'} name={prefix + 'status'} bind:value={draft.status}>
					{#each issueStatuses as status}<option value={status}>{statusLabels[status]}</option>{/each}
				</select>
			</span>
		</div>
		<div>
			<label class:visually-hidden={compact} for={fieldId + '-priority'}>Priority</label>
			<select id={fieldId + '-priority'} name={prefix + 'priority'} bind:value={draft.priority}>
				{#each issuePriorities as priority}<option value={priority}>{compact && priority === 'none' ? 'Priority' : priorityLabels[priority]}</option>{/each}
			</select>
		</div>
		<div>
			<label class:visually-hidden={compact} for={fieldId + '-assignee'}>Assignee</label>
			<select id={fieldId + '-assignee'} name={prefix + 'assigneeId'} bind:value={draft.assigneeId}>
				<option value="">{compact ? 'Assignee' : 'Unassigned'}</option>
				{#if draft.assigneeId && !choices.members.some(({ id }) => id === draft.assigneeId)}<option value={draft.assigneeId}>{formerAssignee ?? 'Former member'}</option>{/if}
				{#each choices.members as member (member.id)}<option value={member.id}>{member.name}</option>{/each}
			</select>
		</div>
		<label class="composer-labels"><span class:visually-hidden={compact}>Labels</span>{#if compact}<Label size={13} aria-hidden="true" />{/if}<input name={prefix + 'labels'} bind:value={draft.labels} placeholder={compact ? 'Labels' : 'bug, onboarding'} maxlength="320" /></label>
		<div>
			<label class:visually-hidden={compact} for={fieldId + '-project'}>Project</label>
			<select id={fieldId + '-project'} name={prefix + 'projectId'} bind:value={draft.projectId} onchange={() => (draft.milestoneId = '')}>
				<option value="">{compact ? 'Project' : 'No project'}</option>
				{#each teamProjects as project (project.id)}<option value={project.id}>{project.title}</option>{/each}
			</select>
		</div>
		<div>
			<label class:visually-hidden={compact} for={fieldId + '-milestone'}>Milestone</label>
			<select id={fieldId + '-milestone'} name={prefix + 'milestoneId'} bind:value={draft.milestoneId} disabled={!draft.projectId}>
				<option value="">{compact ? 'Milestone' : 'No milestone'}</option>
				{#each choices.milestones.filter((milestone) => milestone.projectId === draft.projectId) as milestone (milestone.id)}<option value={milestone.id}>{milestone.title}</option>{/each}
			</select>
		</div>
		<div>
			<label class:visually-hidden={compact} for={fieldId + '-cycle'}>Cycle</label>
			<select id={fieldId + '-cycle'} name={prefix + 'cycleId'} bind:value={draft.cycleId}>
				<option value="">{compact ? 'Cycle' : 'No cycle'}</option>
				{#if draft.cycleId && draft.cycleId !== activeCycle?.id}<option value={draft.cycleId}>Cycle {formerCycle ?? ''} (closed)</option>{/if}
				{#if activeCycle}<option value={activeCycle.id}>Cycle {activeCycle.number}</option>{/if}
			</select>
		</div>
		<label class="composer-estimate"><span class:visually-hidden={compact}>Estimate (points)</span>{#if compact}<ClockOutline size={13} aria-hidden="true" />{/if}<input name={prefix + 'estimate'} type="number" placeholder="Estimate" value={draft.estimate} oninput={(event) => { draft.estimate = event.currentTarget.value; }} min="1" max="100" step="1" /></label>
	</div>
</div>
