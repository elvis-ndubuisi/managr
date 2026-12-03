<script lang="ts">
	import { enhance } from '$app/forms';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import { requestActivityLabels, requestOutcomeLabels, requestTypeLabels } from '#lib/features/intake/request.ts';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	let operation = $state('accept');
	let editing = $derived(data.record.outcome === 'new' || data.record.outcome === 'needs_information');
</script>

<svelte:head><title>{data.record.title} · Triage · Managr</title></svelte:head>
<header class="view-header"><div class="detail-crumb"><a href={'/requests?team=' + data.record.teamId}>Triage / {data.team}</a></div></header>
<section class="workspace-content planning-content team-home">
	<h1>{data.record.title}</h1>
	<p>{requestTypeLabels[data.record.type]} · {requestOutcomeLabels[data.record.outcome]}{data.reporter ? ' · ' + data.reporter : ''}</p>
	{#if data.record.context}<p class="workflow-text">{data.record.context}</p>{/if}
	{#if data.record.customer}<p>Customer organization · {data.record.customer}</p>{/if}
	{#if data.record.sourceUrl}<p><a href={data.record.sourceUrl} target="_blank" rel="noreferrer">Open source</a></p>{/if}
	{#if data.record.issueId}
		<p>{#if data.issueArchived}MNG-{data.issueNumber} · Archived{:else}<a href={'/issues/' + data.record.issueId}>Open MNG-{data.issueNumber}</a>{/if}</p>
	{/if}
	<FormFeedback message={form?.message} />
	{#if editing}
		<form class="workflow-form" method="POST" action="?/review" use:enhance>
			<label>Decision<select name="operation" bind:value={operation}>
				<option value="accept">Accept and create issue</option>
				<option value="link_accept">Accept and link issue</option>
				<option value="duplicate">Link duplicate</option>
				<option value="decline">Decline</option>
				{#if data.record.outcome === 'new'}<option value="request_info">Ask for information</option><option value="reroute">Reroute</option>
				{:else}<option value="add_info">Add information</option>{/if}
			</select></label>
			{#if operation === 'accept'}
				<label>Project<select name="projectId"><option value="">No project</option>{#each data.projects as project (project.id)}<option value={project.id}>{project.title}</option>{/each}</select></label>
				<label>Assignee<select name="assigneeId"><option value="">Unassigned</option>{#each data.members as member (member.id)}<option value={member.id}>{member.name}</option>{/each}</select></label>
			{:else if operation === 'duplicate' || operation === 'link_accept'}
				<label>Existing issue key<input name="issueId" placeholder="MNG-123" required /></label>
			{:else if operation === 'reroute'}
				<label>Receiving team<select name="teamId" required><option value="">Choose a team</option>{#each data.teams.filter(({ id }) => id !== data.record.teamId) as team (team.id)}<option value={team.id}>{team.name}</option>{/each}</select></label>
			{/if}
			<label>{operation === 'add_info' ? 'Additional information' : 'Decision note'}<textarea name="message" maxlength="5000" required={['duplicate', 'decline', 'request_info', 'add_info'].includes(operation)}></textarea></label>
			<button class="button primary">Save decision</button>
		</form>
	{/if}
	<h2>Activity</h2>
	{#each data.history as item (item.id)}
		<div class="workflow-row"><strong>{requestActivityLabels[item.action]}</strong><span>{item.actor ?? 'Former member'} · {item.createdAt.toLocaleDateString()}</span>{#if item.message}<p class="workflow-text">{item.message}</p>{/if}</div>
	{/each}
</section>
