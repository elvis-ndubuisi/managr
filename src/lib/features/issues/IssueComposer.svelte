<script lang="ts">
	import { enhance } from '$app/forms';
	import Check from '#lib/components/icons/Check.svelte';
	import Edit1 from '#lib/components/icons/Edit1.svelte';
	import Plus from '#lib/components/icons/Plus.svelte';
	import Close from '#lib/components/icons/Close.svelte';
	import { tick } from 'svelte';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import type { IssueChoices } from '#lib/server/issues.ts';
	import { getWorkspaceCommands } from './commands';
	import { newIssueDraft } from './issue-draft';
	import IssueFields from './IssueFields.svelte';

	let { choices, action = '/issues?/create', serverError }: {
		choices: IssueChoices;
		action?: string;
		serverError?: string;
	} = $props();
	const { composer, dismissComposer, issueSaved } = getWorkspaceCommands();
	let form: HTMLFormElement;
	let error = $state<string>();
	let notice = $state('');

	async function editChild(key: string) {
		composer.editingChild = key;
		await tick();
		form.querySelector<HTMLInputElement>('[name="child-title"]')?.focus();
	}

	function addChild() {
		const key = crypto.randomUUID();
		const { projectId, milestoneId, cycleId, teamId } = composer.draft;
		composer.children.push({ key, draft: newIssueDraft({ projectId, milestoneId, cycleId, teamId }) });
		void editChild(key);
	}

	function finishChild() {
		const fields = form.querySelectorAll<HTMLInputElement>('input[name^="child-"]');
		for (const field of fields) if (!field.reportValidity()) return;
		const key = composer.editingChild;
		composer.editingChild = null;
		void tick().then(() => {
			form.querySelector<HTMLButtonElement>(`[data-child-key="${key}"]`)?.focus();
		});
	}
</script>

<form class="issue-composer form-stack" method="POST" {action} bind:this={form} use:enhance={({ formData, cancel }) => {
	if (composer.saving) { cancel(); return; }
	composer.saving = true;
	error = '';
	notice = '';
	formData.set('response', 'inline');
	return async ({ result, update }) => {
		try {
			if (result.type === 'redirect') { await update(); return; }
			if (result.type === 'success' && typeof result.data?.issueId === 'string') {
				await issueSaved(result.data.issueId, composer.createMore);
				if (composer.createMore) notice = 'Issue created.';
				return;
			}
			error = result.type === 'failure' && typeof result.data?.message === 'string'
				? result.data.message : 'The issue could not be created. Try again.';
		} finally {
			composer.saving = false;
			if (result.type === 'success' && composer.createMore) {
				await tick();
				form.querySelector<HTMLInputElement>('[name="title"]')?.focus();
			}
		}
	};
}}>
	{#if composer.parent}
		<p class="composer-context">Sub-issue of <a href={`/issues/${composer.parent.id}`}>{composer.parent.title}</a></p>
		<input type="hidden" name="parentId" value={composer.parent.id} />
	{/if}
	<input type="hidden" name="children" value={JSON.stringify(composer.children.map(({ draft }) => draft))} />
	<fieldset class="composer-body" disabled={composer.saving}>
		{#key composer.draft}<IssueFields bind:draft={composer.draft} {choices} compact allowTeam />{/key}
		<div class="composer-children">
			{#if composer.children.length}<h3>Sub-issues</h3>{/if}
			{#each composer.children as child, index (child.key)}
				{#if composer.editingChild === child.key}
					<section class="child-editor" aria-label={`Sub-issue ${index + 1} draft`}>
						<div class="child-heading">
							<h4>Sub-issue {index + 1}</h4>
							<IconButton label="Finish editing sub-issue" onclick={finishChild}><Check size={16} aria-hidden="true" /></IconButton>
							<IconButton label={`Remove sub-issue ${index + 1}`} onclick={() => { composer.children.splice(index, 1); composer.editingChild = null; }}><Close size={16} aria-hidden="true" /></IconButton>
						</div>
						<IssueFields bind:draft={child.draft} {choices} prefix="child-" compact allowTeam />
					</section>
				{:else}
					<div class="child-heading">
						<span>{child.draft.title || 'Untitled sub-issue'}</span>
						<IconButton label={`Edit sub-issue ${index + 1}`} data-child-key={child.key} onclick={() => editChild(child.key)}><Edit1 size={14} aria-hidden="true" /></IconButton>
						<IconButton label={`Remove sub-issue ${index + 1}`} onclick={() => composer.children.splice(index, 1)}><Close size={16} aria-hidden="true" /></IconButton>
					</div>
				{/if}
			{/each}
			<button type="button" class="button secondary" disabled={Boolean(composer.editingChild)} onclick={addChild}><Plus size={15} aria-hidden="true" /> Add sub-issue</button>
		</div>
	</fieldset>
	<FormFeedback message={error ?? serverError} />
	<FormFeedback message={notice} kind="status" />
	<footer class="composer-footer">
		<label class="check-label"><input type="checkbox" bind:checked={composer.createMore} disabled={composer.saving} /> Create more</label>
		<div class="view-actions">
			<button type="button" class="button secondary" onclick={dismissComposer} disabled={composer.saving}>Cancel</button>
			<button class="button primary" disabled={composer.saving}>{composer.saving ? 'Creating…' : 'Create issue'}</button>
		</div>
	</footer>
</form>
