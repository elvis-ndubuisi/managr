<script lang="ts">
	import { enhance } from '$app/forms';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let dialog: HTMLDialogElement;
	let editing = $state<string>();
</script>

<svelte:head><title>Teams · Managr</title></svelte:head>
<header class="view-header">
	<h1>Teams</h1>
	{#if data.canManage}<button class="button primary" onclick={() => dialog.showModal()}>New team</button>{/if}
</header>
<div class="workspace-content planning-content">
	<FormFeedback message={form?.message} />
	<ul class="team-directory">
		{#each data.teams as team (team.id)}
			<li class="surface">
				{#if editing === team.id}
					<form method="POST" action="?/rename" class="form-stack" use:enhance={() => async ({ result, update }) => {
						await update();
						if (result.type === 'success') editing = undefined;
					}}>
						<input type="hidden" name="teamId" value={team.id} />
						<label>Team name<input name="name" value={team.name} required maxlength="80" /></label>
						<div class="view-actions"><button class="button primary">Save name</button><button class="button secondary" type="button" onclick={() => (editing = undefined)}>Cancel</button></div>
					</form>
				{:else}
					<div class="team-heading"><h2><a href={`/teams/${team.id}`}>{team.name}</a></h2>{#if team.isDefault}<span class="tag">Default team</span>{/if}</div>
					<div class="view-actions">
						<a class="button secondary" href={`/issues?team=${team.id}`}>Issues</a>
						<a class="button secondary" href={`/cycles?team=${team.id}`}>Cycles</a>
						<form method="POST" action="?/membership" use:enhance>
							<input type="hidden" name="teamId" value={team.id} />
							<button class="button secondary" name="operation" value={data.joined.includes(team.id) ? 'leave' : 'join'}>{data.joined.includes(team.id) ? 'Leave team' : 'Join team'}</button>
						</form>
						{#if data.canManage}<button class="button secondary quiet-action" onclick={() => (editing = team.id)}>Rename</button>{/if}
					</div>
				{/if}
			</li>
		{/each}
	</ul>
</div>
<dialog bind:this={dialog} class="modal" aria-labelledby="new-team-title">
	<DialogHeader id="new-team-title" title="New team" closeLabel="Close new team" onclose={() => dialog.close()} />
	<form method="POST" action="?/create" class="form-stack" use:enhance={() => async ({ result, update }) => {
		await update();
		if (result.type === 'success') dialog.close();
	}}>
		<label>Team name<input name="name" maxlength="80" required /></label>
		<label>Team slug<input name="slug" placeholder="product-design" maxlength="40" required /></label>
		<FormFeedback message={form?.message} />
		<div class="form-actions"><button class="button secondary" type="button" onclick={() => dialog.close()}>Cancel</button><button class="button primary">Create team</button></div>
	</form>
</dialog>
