<script lang="ts">
	import SettingRow from '#lib/components/SettingRow.svelte';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import { enhance } from '$app/forms';
	import IssueLink from '#lib/features/issues/IssueLink.svelte';
	import Progress from '#lib/features/projects/Progress.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let confirmation: HTMLDialogElement;
	let active = $derived(data.history.find(({ closedAt }) => !closedAt));
	const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
</script>

<svelte:head><title>Cycles · Managr</title></svelte:head>
<header class="view-header"><h1>Cycles</h1>
	{#if active}<button class="button secondary" onclick={() => confirmation.showModal()}>Close current cycle</button>{/if}
</header>
<div class="workspace-content project-detail">
	{#if form?.message}<p class="form-error" role="alert">{form.message}</p>{/if}
	<section class="surface issue-thread" aria-labelledby="cadence-heading">
		<h2 id="cadence-heading">Cycle schedule</h2>
		<form method="POST" action="?/configure" class="form-stack filter-save" use:enhance>
			<SettingRow label="Duration" description="Length of each development cycle"><select aria-label="Duration" id="cycle-cadence" name="cadence" value={data.cadenceDays}>
				{#each [7, 14, 21, 28] as duration}<option value={duration}>{duration / 7} {duration === 7 ? 'week' : 'weeks'}</option>{/each}
			</select></SettingRow>
			<button class="button primary">{active ? 'Save schedule' : 'Start cycles'}</button>
		</form>
		{#if active}<p class="muted">Schedule changes apply to the next cycle.</p>{/if}
	</section>
	{#each data.history as cycle (cycle.id)}
		{@const entries = data.entries.filter((entry) => entry.cycleId === cycle.id)}
		<article class="surface milestone" aria-label={`Cycle ${cycle.number}`}>
			<div class="milestone-heading"><div><h2>Cycle {cycle.number}</h2><p class="muted">{date.format(cycle.startsAt)} – {date.format(cycle.endsAt)}</p></div><span class="tag">{cycle.closedAt ? 'Closed' : 'Active'}</span></div>
			<Progress title={`Cycle ${cycle.number}`} total={entries.length} completed={entries.filter(({ status }) => status === 'done').length} />
			{#each entries as issue (issue.id)}
				<IssueLink {issue} />
			{:else}<p class="muted">No issues in this cycle.</p>{/each}
		</article>
	{/each}
</div>

<dialog bind:this={confirmation} aria-labelledby="close-cycle-heading" class="modal command-modal">
	{#if active}
		<DialogHeader id="close-cycle-heading" title="Close Cycle {active.number}?" closeLabel="Cancel cycle close" onclose={() => confirmation.close()} />
		<form method="POST" action="?/close" class="form-stack" use:enhance={() => async ({ update }) => { confirmation.close(); await update(); }}>
			<input type="hidden" name="id" value={active.id} />
			<p>Unfinished issues move to the next cycle. Completed issues stay here.</p>
			<div class="form-actions"><button class="button secondary" type="button" onclick={() => confirmation.close()}>Cancel</button><button class="button primary">Close cycle</button></div>
		</form>
	{/if}
</dialog>
