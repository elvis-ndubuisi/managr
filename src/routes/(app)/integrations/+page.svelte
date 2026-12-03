<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const labels = { slack: 'Slack', slack_link: 'Slack request link', github: 'GitHub' };
</script>

<svelte:head><title>Integration deliveries · Managr</title></svelte:head>
<header class="view-header"><h1>Integration deliveries</h1></header>
<div class="workspace-content planning-content team-home">
	{#each data.deliveries as delivery (delivery.id)}
		<div class="workflow-row">
			<strong>{labels[delivery.provider]}</strong><span>{delivery.status} · {delivery.attempts} attempts</span>
			{#if delivery.result?.startsWith('/')}<a href={delivery.result}>Open result</a>{:else if delivery.result}<span>{delivery.result}</span>{/if}
			{#if delivery.status === 'failed' || delivery.status === 'uncertain'}
				<form method="POST" action="?/retry" use:enhance>
					{#if delivery.status === 'uncertain'}<label><input type="checkbox" name="checked" value="yes" required /> I checked the Slack thread</label>{/if}
					<button class="button secondary" name="id" value={delivery.id}>Retry delivery</button>
				</form>
			{/if}
		</div>
	{:else}
		<p>No deliveries yet.</p>
	{/each}
</div>
