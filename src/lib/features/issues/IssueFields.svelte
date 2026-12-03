<script lang="ts">
	import { issuePriorities, issueStatuses, priorityLabels, statusLabels } from './issue';
	import type { IssueChoices, getIssue } from '#lib/server/issues.ts';
	import Markdown from '#lib/components/Markdown.svelte';
	import { untrack } from 'svelte';

	type Issue = NonNullable<Awaited<ReturnType<typeof getIssue>>>;
	let { issue, choices }: { issue?: Issue; choices: IssueChoices } = $props();
	const fieldId = $props.id();
	const initial = untrack(() => issue);
	let title = $state(initial?.title ?? '');
	let projectId = $state(initial?.projectId ?? '');
	let milestoneId = $state(initial?.milestoneId ?? '');
	let description = $state(initial?.description ?? '');
	let statusValue = $state(initial?.status ?? 'backlog');
	let priorityValue = $state(initial?.priority ?? 'none');
	let assigneeId = $state(initial?.assigneeId ?? '');
	let labels = $state(initial?.labels.join(', ') ?? '');
	let estimate = $state(initial?.estimate ?? undefined);
	let cycleId = $state(initial?.cycleId ?? '');
	let preview = $state(false);
</script>

<label>Title <input name="title" bind:value={title} required maxlength="160" placeholder="Give this issue a title" /></label>
<div class="rich-field">
	<div class="field-heading">
		<label for={`${fieldId}-description`}>Description</label>
		<button type="button" class="text-button" aria-pressed={preview} onclick={() => (preview = !preview)}>{preview ? 'Edit description' : 'Preview'}</button>
	</div>
	<textarea id={`${fieldId}-description`} name="description" bind:value={description} rows="6" maxlength="20000" hidden={preview} placeholder="Add context or acceptance criteria. Markdown supported."></textarea>
	{#if preview}<div class="markdown-preview"><Markdown text={description || 'No description.'} /></div>{/if}
</div>
<div class="field-grid">
	<div>
		<label for={`${fieldId}-status`}>Status</label>
		<select id={`${fieldId}-status`} name="status" bind:value={statusValue}>
			{#each issueStatuses as status}<option value={status}>{statusLabels[status]}</option>{/each}
		</select>
	</div>
	<div>
		<label for={`${fieldId}-priority`}>Priority</label>
		<select id={`${fieldId}-priority`} name="priority" bind:value={priorityValue}>
			{#each issuePriorities as priority}<option value={priority}>{priorityLabels[priority]}</option>{/each}
		</select>
	</div>
	<div>
		<label for={`${fieldId}-assignee`}>Assignee</label>
		<select id={`${fieldId}-assignee`} name="assigneeId" bind:value={assigneeId}>
			<option value="">Unassigned</option>
			{#if issue?.assigneeId && !choices.members.some(({ id }) => id === issue.assigneeId)}<option value={issue.assigneeId}>{issue.assigneeName ?? 'Former member'}</option>{/if}
			{#each choices.members as member (member.id)}<option value={member.id}>{member.name}</option>{/each}
		</select>
	</div>
	<label>Labels <input name="labels" bind:value={labels} placeholder="bug, onboarding" maxlength="320" /></label>
	<label>Estimate (points) <input name="estimate" type="number" bind:value={estimate} min="1" max="100" step="1" /></label>
	<div>
		<label for={`${fieldId}-cycle`}>Cycle</label>
		<select id={`${fieldId}-cycle`} name="cycleId" bind:value={cycleId}>
			<option value="">No cycle</option>
			{#if issue?.cycleId && issue.cycleId !== choices.activeCycle?.id}<option value={issue.cycleId}>Cycle {issue.cycleNumber} (closed)</option>{/if}
			{#if choices.activeCycle}<option value={choices.activeCycle.id}>Cycle {choices.activeCycle.number}</option>{/if}
		</select>
	</div>
	<div>
		<label for={`${fieldId}-project`}>Project</label>
		<select id={`${fieldId}-project`} name="projectId" bind:value={projectId} onchange={() => (milestoneId = '')}>
			<option value="">No project</option>
			{#each choices.projects as project (project.id)}<option value={project.id}>{project.title}</option>{/each}
		</select>
	</div>
	<div>
		<label for={`${fieldId}-milestone`}>Milestone</label>
		<select id={`${fieldId}-milestone`} name="milestoneId" bind:value={milestoneId} disabled={!projectId}>
			<option value="">No milestone</option>
			{#each choices.milestones.filter((milestone) => milestone.projectId === projectId) as milestone (milestone.id)}<option value={milestone.id}>{milestone.title}</option>{/each}
		</select>
	</div>
</div>
