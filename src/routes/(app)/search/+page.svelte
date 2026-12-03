<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	function resultPage(page: number) {
		const query = new URLSearchParams({ q: data.q, page: String(page) });
		if (data.team) query.set('team', data.team);
		return '/search?' + query;
	}
</script>

<svelte:head><title>Search · Managr</title></svelte:head>
<header class="view-header"><h1>Search</h1></header>
<section class="workspace-content planning-content team-home">
	<form class="workflow-filters" method="GET" action="/search" role="search">
		<label>Search issues and projects<input type="search" name="q" value={data.q} maxlength="200" placeholder="Title, description, or issue key" /></label>
		<label>Team<select name="team" value={data.team ?? ''}><option value="">All teams</option>{#each data.teams as team (team.id)}<option value={team.id}>{team.name}</option>{/each}</select></label>
		<button class="button primary">Search</button>
	</form>
	{#if data.q}
		<h2>Issues</h2>
		{#each data.results.issues as issue (issue.id)}
			<a class="workflow-row" href={'/issues/' + issue.id}><span>MNG-{issue.number}</span><strong>{issue.title}</strong></a>
		{:else}<p>No matching issues.</p>{/each}
		<h2>Projects</h2>
		{#each data.results.projects as project (project.id)}
			<a class="workflow-row" href={'/projects/' + project.id}><strong>{project.title}</strong></a>
		{:else}<p>No matching projects.</p>{/each}
		<nav class="workflow-filters" aria-label="Search pages">
			{#if data.page > 1}<a class="button" href={resultPage(data.page - 1)}>Previous</a>{/if}
			{#if data.results.hasNext && data.page < 200}<a class="button" href={resultPage(data.page + 1)}>Next</a>{/if}
		</nav>
	{/if}
</section>
