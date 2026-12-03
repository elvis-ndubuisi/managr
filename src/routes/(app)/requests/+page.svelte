<script lang="ts">
	import { enhance } from '$app/forms';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import { requestTypes, requestTypeLabels, requestOutcomeLabels } from '#lib/features/intake/request.ts';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	let createOpen = $state(false);
</script>

<svelte:head><title>Triage · Managr</title></svelte:head>
<header class="view-header"><h1>Triage</h1><button class="button primary" onclick={() => createOpen = !createOpen} aria-expanded={createOpen}>New request</button></header>
<section class="workspace-content planning-content team-home">
	{#if createOpen || form?.message}
		<form class="workflow-form" method="POST" action="?/create" use:enhance>
			<label>Summary<input name="title" maxlength="160" required /></label>
			<label>Receiving team<select name="teamId" value={data.team ?? data.teamChoices.find((team) => team.isDefault)?.id}>{#each data.teamChoices as team (team.id)}<option value={team.id}>{team.name}</option>{/each}</select></label>
			<label>Request type<select name="type">{#each requestTypes as type}<option value={type}>{requestTypeLabels[type]}</option>{/each}</select></label>
			<label>Context<textarea name="context" rows="4" maxlength="20000"></textarea></label>
			<label>Customer organization<input name="customer" maxlength="160" /></label>
			<label>Source link<input name="sourceUrl" type="url" maxlength="2048" /></label>
			<FormFeedback message={form?.message} />
			<button class="button primary">Submit request</button>
		</form>
	{/if}
	<nav class="workflow-filters" aria-label="Triage teams">
		<a class="button" href="/requests" aria-current={!data.team ? 'page' : undefined}>All teams</a>
		{#each data.teamChoices as team (team.id)}<a class="button" href={'/requests?team=' + team.id} aria-current={team.id === data.team ? 'page' : undefined}>{team.name}</a>{/each}
	</nav>
	{#each data.requests as item (item.id)}
		<a class="workflow-row" href={'/requests/' + item.id}><strong>{item.title}</strong><span>{item.team} · {requestTypeLabels[item.type]}</span><span>{requestOutcomeLabels[item.outcome]}</span></a>
	{:else}
		<p>No requests yet.</p>
	{/each}
</section>
