<script lang="ts">
	import ListFilter from '@lucide/svelte/icons/list-filter';
	import X from '@lucide/svelte/icons/x';
	import Popover from '#lib/components/Popover.svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import type { IssueChoices } from '#lib/server/issues.ts';
	import type { savedIssueViews } from '#lib/server/issue-views.ts';
	import { issuePriorities, issueStatuses, priorityLabels, statusLabels } from './issue';
	import { issueViewHref, type IssueFilters, type IssueView } from './issue-view';

	let { view, filters, choices, savedViews }: {
		view: IssueView;
		filters: IssueFilters;
		choices: IssueChoices;
		savedViews: Awaited<ReturnType<typeof savedIssueViews>>;
	} = $props();
	const fieldId = $props.id();
	const criteria = ['team', 'status', 'priority', 'project', 'assignee', 'label'] as const;
	const labels = { team: 'Team', status: 'Status', priority: 'Priority', project: 'Project', assignee: 'Assignee', label: 'Label' };
	let active = $derived(criteria.filter((name) => filters[name]));
	function valueLabel(name: (typeof criteria)[number]) {
		if (name === 'team') return choices.teams.find(({ id }) => id === filters.team)?.name ?? 'Unavailable team';
		if (name === 'status' && filters.status) return statusLabels[filters.status];
		if (name === 'priority' && filters.priority) return priorityLabels[filters.priority];
		if (name === 'project') return choices.projects.find(({ id }) => id === filters.project)?.title ?? 'Unavailable project';
		if (name === 'assignee') return choices.members.find(({ id }) => id === filters.assignee)?.name ?? 'Former member';
		return filters.label;
	}
	function removeHref(name: (typeof criteria)[number]) {
		const next = { ...filters };
		delete next[name];
		return issueViewHref(view, next);
	}
	let viewAction = $derived(`${page.url.pathname}${page.url.search ? `?${page.url.searchParams}&/view` : '?/view'}`);
</script>

<div class="view-controls">
<Popover label="Filter" align="end">
	{#snippet trigger()}<ListFilter size={15} aria-hidden="true" />{#if active.length}<span class="count">{active.length}</span>{/if}{/snippet}
	{#snippet children()}
	<h2>Filters and saved views</h2>
	<form method="GET" action="/issues" class="form-stack">
		<input type="hidden" name="view" value={view} />
		{#if filters.scope}<input type="hidden" name="scope" value={filters.scope} />{/if}
		<div class="view-filter-fields">
			<div><label for={`${fieldId}-team`}>Team</label><select name="team" id={`${fieldId}-team`} value={filters.team ?? ''}>
				<option value="">All teams</option>
				{#each choices.teams as team (team.id)}<option value={team.id}>{team.name}</option>{/each}
			</select></div>
			<div><label for={`${fieldId}-status`}>Status</label><select name="status" id={`${fieldId}-status`} value={filters.status ?? ''}>
				<option value="">Any status</option>
				{#each issueStatuses as status}<option value={status}>{statusLabels[status]}</option>{/each}
			</select></div>
			<div><label for={`${fieldId}-priority`}>Priority</label><select name="priority" id={`${fieldId}-priority`} value={filters.priority ?? ''}>
				<option value="">Any priority</option>
				{#each issuePriorities as priority}<option value={priority}>{priorityLabels[priority]}</option>{/each}
			</select></div>
			<div><label for={`${fieldId}-project`}>Project</label><select name="project" id={`${fieldId}-project`} value={filters.project ?? ''}>
				<option value="">Any project</option>
				{#each choices.projects as project (project.id)}<option value={project.id}>{project.title}</option>{/each}
			</select></div>
			<div><label for={`${fieldId}-assignee`}>Assignee</label><select name="assignee" id={`${fieldId}-assignee`} value={filters.assignee ?? ''}>
				<option value="">Any assignee</option>
				{#each choices.members as member (member.id)}<option value={member.id}>{member.name}</option>{/each}
			</select></div>
			<label>Label <input name="label" value={filters.label ?? ''} maxlength="30" /></label>
		</div>
		<div class="filter-actions"><button class="button secondary">Apply filters</button><a href={issueViewHref(view, { scope: filters.scope })}>Clear filters</a></div>
	</form>
	<details class="filter-views">
		<summary>Saved views</summary>
		<form method="POST" action={viewAction} class="form-stack filter-save" use:enhance>
			<input type="hidden" name="view" value={view} />
			{#each Object.entries(filters) as [name, value]}<input type="hidden" {name} {value} />{/each}
			<label>View name <input name="title" maxlength="80" required /></label>
			<button class="button secondary">Save current view</button>
		</form>
		{#if savedViews.length}
			<ul class="saved-views">
				{#each savedViews as saved (saved.id)}
					<li>
						<a href={issueViewHref(saved.view, saved.filters)}>{saved.title}</a>
						<form method="POST" action={viewAction} use:enhance>
							<input type="hidden" name="id" value={saved.id} />
							<button class="text-button" name="operation" value="delete" aria-label={`Delete saved view ${saved.title}`}>Remove</button>
						</form>
					</li>
				{/each}
			</ul>
		{/if}
	</details>
	{/snippet}
</Popover>
{#each active as name (name)}
	<a class="filter-chip" href={removeHref(name)} aria-label={`Remove ${labels[name].toLowerCase()} filter`} title={`Remove ${labels[name].toLowerCase()} filter`}>{labels[name]} <strong>{valueLabel(name)}</strong> <X size={13} aria-hidden="true" /></a>
{/each}
</div>
