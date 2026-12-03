<script lang="ts">
	import ChevronDown from '#lib/components/icons/ChevronDown.svelte';
	import ArrowUpRight from '#lib/components/icons/ArrowUpRight.svelte';
	import { onMount } from 'svelte';
	import type { getIssue, IssueChoices } from '#lib/server/issues.ts';
	import { issuePriorities, issueStatuses, priorityLabels, statusLabels } from './issue';
	import type { IssueDraft } from './issue-draft';
	import StatusMark from './StatusMark.svelte';

	let { issue, choices, saving, onsave }: {
		issue: NonNullable<Awaited<ReturnType<typeof getIssue>>>;
		choices: IssueChoices;
		saving: boolean;
		onsave: (property: keyof IssueDraft, value: string) => Promise<boolean>;
	} = $props();
	const fieldId = $props.id();
	let open = $state(true);
	onMount(() => {
		const narrow = window.matchMedia('(max-width: 760px)');
		const sync = () => { open = !narrow.matches; };
		sync();
		narrow.addEventListener('change', sync);
		return () => narrow.removeEventListener('change', sync);
	});

	async function select(event: Event, property: keyof IssueDraft) {
		const field = event.currentTarget as HTMLSelectElement;
		if (!(await onsave(property, field.value))) field.value = String(issue[property] ?? '');
	}

	let activeCycle = $derived(choices.activeCycles.find((cycle) => cycle.teamId === issue.teamId));
	let properties = $derived([
		{ property: 'status', label: 'Status', value: issue.status, options: issueStatuses.map((value) => ({ value, label: statusLabels[value] })) },
		{ property: 'priority', label: 'Priority', value: issue.priority, options: issuePriorities.map((value) => ({ value, label: priorityLabels[value] })) },
		{ property: 'assigneeId', label: 'Assignee', value: issue.assigneeId ?? '', options: [
			{ value: '', label: 'Unassigned' },
			...(issue.assigneeId && !choices.members.some(({ id }) => id === issue.assigneeId) ? [{ value: issue.assigneeId, label: issue.assigneeName ?? 'Former member' }] : []),
			...choices.members.map(({ id, name }) => ({ value: id, label: name }))
		] },
		{ property: 'projectId', label: 'Project', value: issue.projectId ?? '', options: [
			{ value: '', label: 'No project' },
			...choices.projects.filter((project) => project.teamIds.includes(issue.teamId)).map(({ id, title }) => ({ value: id, label: title }))
		] },
		{ property: 'milestoneId', label: 'Milestone', value: issue.milestoneId ?? '', disabled: !issue.projectId, options: [
			{ value: '', label: 'No milestone' },
			...choices.milestones.filter(({ projectId }) => projectId === issue.projectId).map(({ id, title }) => ({ value: id, label: title }))
		] },
		{ property: 'cycleId', label: 'Cycle', value: issue.cycleId ?? '', options: [
			{ value: '', label: 'No cycle' },
			...(issue.cycleId && issue.cycleId !== activeCycle?.id ? [{ value: issue.cycleId, label: `Cycle ${issue.cycleNumber} (closed)` }] : []),
			...(activeCycle ? [{ value: activeCycle.id, label: `Cycle ${activeCycle.number}` }] : [])
		] }
	] satisfies { property: keyof IssueDraft; label: string; value: string; disabled?: boolean; options: { value: string; label: string }[] }[]);
</script>

<aside class="surface issue-properties" aria-label="Issue properties">
	<details bind:open>
		<summary>Properties <ChevronDown size={16} aria-hidden="true" /></summary>
		<fieldset disabled={saving} class="properties-fields">
			{#each properties as item (item.property)}
				<div class="inline-property">
					<label for={fieldId + item.property}>{item.label}</label>
					<span class="property-choice">
						{#if item.property === 'status'}<StatusMark status={issue.status} />{/if}
						<select id={fieldId + item.property} value={item.value} disabled={item.disabled} onchange={(event) => void select(event, item.property)}>
							{#each item.options as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
						</select>
						{#if item.property === 'projectId' && issue.projectId}
							<a class="icon-button" href={`/projects/${issue.projectId}`} aria-label="Open issue project" title="Open issue project"><ArrowUpRight size={15} aria-hidden="true" /></a>
						{:else if item.property === 'cycleId' && issue.cycleId}
							<a class="icon-button" href={`/cycles?team=${issue.teamId}`} aria-label="Open cycles" title="Open cycles"><ArrowUpRight size={15} aria-hidden="true" /></a>
						{/if}
					</span>
				</div>
			{/each}
			{#snippet propertyForm(property: 'estimate' | 'labels', label: string, value: string)}
				{#key value}
					<form class="inline-property property-form" onsubmit={(event) => {
						event.preventDefault();
						const field = event.currentTarget.elements.namedItem(property) as HTMLInputElement;
						void onsave(property, field.value);
					}}>
						<label for={fieldId + property}>{label}</label>
						{#if property === 'estimate'}
							<input type="number" id={fieldId + property} name={property} {value} min="1" max="100" step="1" placeholder="None" />
						{:else}
							<input id={fieldId + property} name={property} {value} maxlength="320" placeholder="No labels" />
						{/if}
						<button class="text-button" type="submit" aria-label={`Save ${label.toLowerCase()}`}>Save</button>
					</form>
				{/key}
			{/snippet}
			{@render propertyForm('estimate', 'Estimate (points)', String(issue.estimate ?? ''))}
			{@render propertyForm('labels', 'Labels', issue.labels.join(', '))}
		</fieldset>
	</details>
</aside>
