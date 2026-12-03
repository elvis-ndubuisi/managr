<script lang="ts">
	import { enhance } from '$app/forms';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import InitiativeFields from '#lib/features/roadmap/InitiativeFields.svelte';
	import { initiativeStatusLabels } from '#lib/features/projects/planning.ts';
	import { targetDateLabel } from '#lib/features/projects/progress.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let dialog: HTMLDialogElement;
	let saving = $state(false);
</script>

<svelte:head><title>Roadmap · Managr</title></svelte:head>
<header class="view-header"><h1>Roadmap</h1><button class="button primary" onclick={() => dialog.showModal()}>New initiative</button></header>
<div class="workspace-content planning-content">
	{#if data.initiatives.length}
		<ul class="initiative-list">
			{#each data.initiatives as initiative (initiative.id)}
				<li>
					<a href={`/roadmap/${initiative.id}`}>
						<strong>{initiative.title}</strong>
						<span class="tag">{initiativeStatusLabels[initiative.status]}</span>
						<span class="muted">{initiative.projectCount} {initiative.projectCount === 1 ? 'project' : 'projects'}</span>
						{#if initiative.targetDate}<span class="target-date">{targetDateLabel(initiative.targetDate)}</span>{/if}
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<EmptyState title="No initiatives yet" description="Create an initiative to plan projects around a shared goal." />
	{/if}
</div>
<dialog bind:this={dialog} class="modal" aria-labelledby="initiative-create-title">
	<DialogHeader id="initiative-create-title" title="New initiative" closeLabel="Close new initiative" onclose={() => dialog.close()} />
	<form method="POST" action="?/create" class="form-stack" use:enhance={() => {
		saving = true;
		return async ({ update }) => { try { await update({ reset: false }); } finally { saving = false; } };
	}}>
		<InitiativeFields members={data.members} />
		<FormFeedback message={form?.message} />
		<div class="form-actions"><button class="button secondary" type="button" onclick={() => dialog.close()}>Cancel</button><button class="button primary" disabled={saving}>Create initiative</button></div>
	</form>
</dialog>
