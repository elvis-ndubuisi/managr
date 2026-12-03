<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { onMount } from 'svelte';
	let { workspace, member, commands, create }: { workspace: string; member: string; commands: () => void; create: () => void } = $props();
	let dark = $state(false);
	let expanded = $state(false);
	let account: HTMLDetailsElement;
	const links = [['Issues','/issues','M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0m5 1 2 2 4-5'],['Projects','/projects','m12 3 9 5-9 5-9-5z M3 8v9l9 5 9-5V8 M12 13v9'],['Cycles','/cycles','M20 10a8 8 0 1 0-1 7 M20 4v6h-6']];
	onMount(() => { dark = document.documentElement.dataset.theme === 'dark'; });
	afterNavigate(({ from }) => {
		if (!from) return;
		expanded = false;
		if (account) account.open = false;
	});
	function toggleTheme() {
		dark = !dark;
		document.documentElement.dataset.theme = dark ? 'dark' : 'light';
		try { localStorage.setItem('managr-theme', document.documentElement.dataset.theme); } catch {}
	}
</script>

<aside class="workspace-nav" class:expanded>
	<div class="workspace-heading"><a class="workspace-brand" href="/issues"><span class="brand-mark">M</span><span>{workspace}</span></a>
	<button class="nav-toggle" aria-label="Workspace navigation" aria-expanded={expanded} onclick={() => expanded = !expanded}>☰</button></div>
	<div class="nav-tools"><button onclick={commands}>Commands <kbd>⌘ K</kbd></button><button aria-label="Create an issue" onclick={create}>＋</button></div>
	<nav aria-label="Workspace"><small>Workspace</small>{#each links as [label, href, path]}
		<a {href} aria-current={page.url.pathname.split('/')[1] === href.slice(1) ? 'page' : undefined}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d={path}/></svg>{label}</a>
	{/each}</nav>
	<details class="account-menu" bind:this={account}><summary><span class="member-avatar">{member.slice(0,1)}</span>{member}</summary>
		<div><button aria-pressed={dark} onclick={toggleTheme}>Dark appearance</button><a href="/design-system">Component gallery</a><form method="POST" action="/logout"><button>Sign out</button></form></div>
	</details>
</aside>
