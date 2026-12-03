<script lang="ts">
	import Plus from '#lib/components/icons/Plus.svelte';
	import { enhance } from '$app/forms';
	import { issueKey } from './issue';
	import { relationLabels } from './relations';
	import type { issueRelationsPage } from '#lib/server/issue-relations.ts';

	let { relations, addSubIssue }: { relations: Awaited<ReturnType<typeof issueRelationsPage>>; addSubIssue?: () => void } = $props();
	let adding = $state(false);
	const fieldId = $props.id();
	let subIssues = $derived(relations.related.filter(({ label }) => label === relationLabels.child));
	let otherIssues = $derived(relations.related.filter(({ label }) => label !== relationLabels.child));
</script>

{#snippet linkRow(relation: (typeof relations.related)[number])}
	<div class="related-row">
		{#snippet summary()}
			<span class="tag">{relation.label}</span><span class="issue-key">{issueKey(relation.issue)}</span>{relation.issue.title}
		{/snippet}
		{#if relation.issue.archivedAt}<span class="project-issue">{@render summary()} <span class="muted">Archived</span></span>
		{:else}<a class="project-issue" href={`/issues/${relation.issue.id}`}>{@render summary()}</a>{/if}
		<form method="POST" action="?/relation" use:enhance>
			<input type="hidden" name="relationId" value={relation.id} />
			<button class="text-button" name="operation" value="remove" aria-label={`Remove ${relation.label.toLowerCase()} link to ${relation.issue.title}`}>Remove</button>
		</form>
	</div>
{/snippet}

{#if addSubIssue || subIssues.length}
	<section class="surface issue-thread issue-links" aria-labelledby={fieldId + '-children'}>
		<div class="field-heading">
			<h2 id={fieldId + '-children'} class:visually-hidden={!subIssues.length}>Sub-issues</h2>
			{#if addSubIssue}<button class="button secondary quiet-action" onclick={addSubIssue}><Plus size={15} aria-hidden="true" /> Add sub-issue</button>{/if}
		</div>
		{#each subIssues as relation (relation.id)}
			{@render linkRow(relation)}
		{/each}
	</section>
{/if}

{#if otherIssues.length || relations.choices.length}
	<section class="surface issue-thread issue-links" aria-labelledby={fieldId + '-related'}>
		<h2 id={fieldId + '-related'} class:visually-hidden={!otherIssues.length && !adding}>Related issues</h2>
		{#each otherIssues as relation (relation.id)}
			{@render linkRow(relation)}
		{/each}
		{#if relations.choices.length}
			{#if adding}
				<form method="POST" action="?/relation" class="form-stack" use:enhance={() => async ({ result, update }) => {
					await update();
					if (result.type === 'success') adding = false;
				}}>
					<div class="field-grid">
						<div><label for={`${fieldId}-kind`}>Relationship</label><select name="direction" id={`${fieldId}-kind`}>
							{#each Object.entries(relationLabels) as [direction, label]}<option value={direction}>{label}</option>{/each}
						</select></div>
						<div><label for={`${fieldId}-issue`}>Issue to link</label><select name="relatedId" id={`${fieldId}-issue`} required>
							<option value="">Choose an issue</option>
							{#each relations.choices as issue (issue.id)}<option value={issue.id}>{issueKey(issue)} {issue.title}</option>{/each}
						</select></div>
					</div>
					<div class="form-actions"><button type="button" class="button secondary" onclick={() => (adding = false)}>Cancel</button><button class="button primary">Save link</button></div>
				</form>
			{:else}<div><button class="button secondary quiet-action" onclick={() => (adding = true)}>Link issue</button></div>{/if}
		{/if}
	</section>
{/if}
