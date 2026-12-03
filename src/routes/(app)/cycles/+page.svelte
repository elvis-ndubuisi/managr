<script lang="ts">
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import SettingRow from '#lib/components/SettingRow.svelte';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { enhance } from '$app/forms';
	import IssueLink from '#lib/features/issues/IssueLink.svelte';
	import Progress from '#lib/features/projects/Progress.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let confirmation: HTMLDialogElement;
	let actionPrefix = $derived(page.url.searchParams.has('team') ? `?team=${data.team.id}&` : '?');
	let active = $derived(data.history.find(({ closedAt }) => !closedAt));
	const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
</script>

<svelte:head><title>Cycles · Managr</title></svelte:head>
<header class="view-header"><h1>Cycles</h1>
	<div class="view-actions">
		<select class="planning-select" aria-label="Cycle team" value={data.team.id} onchange={(event) => goto(`/cycles?team=${event.currentTarget.value}`)}>
			{#each data.issueChoices.teams as team (team.id)}<option value={team.id}>{team.name}</option>{/each}
		</select>
		{#if active && data.canManage}<button class="button secondary" onclick={() => confirmation.showModal()}>Close current cycle</button>{/if}
	</div>
</header>
<div class="workspace-content project-detail cycle-content">
	<FormFeedback message={form?.message} />
	<section class="surface issue-thread" aria-labelledby="cadence-heading">
		<h2 id="cadence-heading">Cycle schedule</h2>
		{#if data.canManage}<form method="POST" action={actionPrefix + '/configure'} class="form-stack filter-save" use:enhance>
			<input type="hidden" name="teamId" value={data.team.id} />
			<SettingRow label="Duration" description="Length of each development cycle"><select aria-label="Duration" id="cycle-cadence" name="cadence" value={data.cadenceDays}>
				{#each [7, 14, 21, 28] as duration}<option value={duration}>{duration / 7} {duration === 7 ? 'week' : 'weeks'}</option>{/each}
			</select></SettingRow>
			<button class="button primary">{active ? 'Save schedule' : 'Start cycles'}</button>
		</form>{:else}<p class="muted">{active ? `Every ${data.cadenceDays / 7} ${data.cadenceDays === 7 ? 'week' : 'weeks'}` : 'Cycles have not started for this team.'}</p>{/if}
		{#if active && data.canManage}<p class="muted">Schedule changes apply to the next cycle.</p>{/if}
	</section>
	{#each data.history as cycle (cycle.id)}
		{@const entries = data.entries.filter((entry) => entry.cycleId === cycle.id)}
		{@const report = data.reports.find(({ cycleId }) => cycleId === cycle.id)}
		<article class="surface milestone" aria-label={`Cycle ${cycle.number}`}>
			<div class="milestone-heading"><div><h2><a href={`/issues?team=${data.team.id}&cycle=${cycle.id}`}>Cycle {cycle.number}</a></h2><p class="muted">{date.format(cycle.startsAt)} – {date.format(cycle.endsAt)}</p></div><span class="tag">{cycle.closedAt ? 'Closed' : 'Active'}</span></div>
			<Progress title={`Cycle ${cycle.number}`} total={entries.length} completed={entries.filter(({ status }) => status === 'done').length} />
			{#if report}
				<p class="muted">At close · {report.completed} completed · {report.rolledOver} rolled over</p>
				<p class="muted">Estimate points · {report.completedEstimate} completed · {report.rolledOverEstimate} rolled over</p>
			{:else if cycle.closedAt}
				<p class="muted">Closed before cycle reporting began.</p>
			{/if}
			{#each entries as issue (issue.id)}
				<IssueLink {issue} />
			{:else}<p class="muted">No issues in this cycle.</p>{/each}
		</article>
	{/each}
</div>

<dialog bind:this={confirmation} aria-labelledby="close-cycle-heading" class="modal command-modal">
	{#if active}
		<DialogHeader id="close-cycle-heading" title="Close Cycle {active.number}?" closeLabel="Cancel cycle close" onclose={() => confirmation.close()} />
		<form method="POST" action={actionPrefix + '/close'} class="form-stack" use:enhance={() => async ({ update }) => { confirmation.close(); await update(); }}>
			<input type="hidden" name="id" value={active.id} />
			<input type="hidden" name="teamId" value={data.team.id} />
			<p>Unfinished issues move to the next cycle. Completed issues stay here.</p>
			<div class="form-actions"><button class="button secondary" type="button" onclick={() => confirmation.close()}>Cancel</button><button class="button primary">Close cycle</button></div>
		</form>
	{/if}
</dialog>
