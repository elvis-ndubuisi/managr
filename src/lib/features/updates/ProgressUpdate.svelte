<script lang="ts">
	import Markdown from '#lib/components/Markdown.svelte';
	import { healthLabels } from './update';
	import type { listUpdates } from '#lib/server/updates.ts';
	let { item, link = false }: { item: Awaited<ReturnType<typeof listUpdates>>[number]; link?: boolean } = $props();
	const day = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
	let path = $derived(item.record.projectId ? '/updates/project/' + item.record.projectId : '/updates/initiative/' + item.record.initiativeId);
</script>

<article class="surface workflow-update" id={'update-' + item.record.id}>
	{#if link}<h2><a href={path + '#update-' + item.record.id}>{item.project ?? item.initiative}</a></h2>{/if}
	<p><strong>{healthLabels[item.record.health]}</strong> · {item.author ?? 'Former member'} · {day.format(item.record.publishedAt)}{item.record.editedAt ? ' · Edited' : ''}</p>
	<Markdown text={item.record.summary} />
	{#if item.record.blockers}<h3>Blockers</h3><Markdown text={item.record.blockers} />{/if}
	{#if item.record.milestoneId}<p>Milestone · <a href={'/projects/' + item.record.milestoneProjectId + '#milestone-' + item.record.milestoneId}>{item.milestone}</a></p>{/if}
	{#if item.record.nextCheckpoint}<p>Next checkpoint · {item.record.nextCheckpoint}</p>{/if}
	<p class="muted">At publication · {item.record.snapshot.completed} of {item.record.snapshot.total} issues completed · {item.record.snapshot.completedEstimate} of {item.record.snapshot.estimated} estimate points</p>
</article>
