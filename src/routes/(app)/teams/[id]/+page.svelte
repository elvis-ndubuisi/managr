<script lang="ts">
	import { issueViewHref, savedViewHref } from '#lib/features/issues/issue-view.ts';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	let filters = $derived({ team: data.team.id });
</script>

<svelte:head><title>{data.team.name} · Teams · Managr</title></svelte:head>
<header class="view-header"><h1>{data.team.name}</h1></header>
<div class="workspace-content planning-content team-home">
	<section class="surface">
		<h2>Issues</h2>
		<nav class="view-actions" aria-label="Team issues">
			<a class="button secondary" href={issueViewHref('list', filters)}>All issues</a>
			<a class="button secondary" href={issueViewHref('list', { ...filters, scope: 'active' })}>Active</a>
			<a class="button secondary" href={issueViewHref('list', { ...filters, scope: 'backlog' })}>Backlog</a>
			<a class="button secondary" href={issueViewHref('board', filters)}>Board</a>
			<a class="button secondary" href={`/requests?team=${data.team.id}`}>Triage</a>
		</nav>
	</section>
	<section class="surface">
		<h2>Cycles</h2>
		<div class="view-actions">
			{#if data.activeCycle}
				<a class="button secondary" href={issueViewHref('list', { ...filters, cycle: data.activeCycle.id })}>Current cycle</a>
				<a class="button secondary" href={issueViewHref('board', { ...filters, cycle: data.activeCycle.id })}>Current cycle board</a>
			{/if}
			<a class="button secondary" href={`/cycles?team=${data.team.id}`}>Cycle history and settings</a>
		</div>
	</section>
	<section class="surface">
		<h2>Projects</h2>
		<ul class="initiative-list">
			{#each data.projects as project (project.id)}
				<li><a href={`/projects/${project.id}?team=${data.team.id}`}>{project.title}</a></li>
			{:else}<li>No projects yet.</li>{/each}
		</ul>
	</section>
	<section class="surface">
		<h2>Views</h2>
		<ul class="initiative-list">
			{#each data.views as view (view.id)}
				<li><a href={savedViewHref(view.id)}>{view.title}</a></li>
			{:else}<li>No team views yet.</li>{/each}
		</ul>
	</section>
</div>
