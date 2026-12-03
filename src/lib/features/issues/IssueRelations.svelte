<script lang="ts">
	import { enhance } from '$app/forms';
	import { issueKey } from './issue';
	import { relationLabels } from './relations';
	import type { issueRelationsPage } from '#lib/server/issue-relations.ts';

	let { relations }: { relations: Awaited<ReturnType<typeof issueRelationsPage>> } = $props();
	let adding = $state(false);
	const fieldId = $props.id();
</script>

<section class="surface issue-thread" aria-labelledby="relations-heading">
	<h2 id="relations-heading">Related issues</h2>
	{#each relations.related as relation (relation.id)}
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
	{:else}<p class="muted">No linked issues.</p>{/each}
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
		{:else}<div><button class="button secondary" onclick={() => (adding = true)}>Link issue</button></div>{/if}
	{/if}
</section>
