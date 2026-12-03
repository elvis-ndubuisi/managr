<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import Bookmark from '#lib/components/icons/Bookmark.svelte';
	import ChevronDown from '#lib/components/icons/ChevronDown.svelte';
	import Search1 from '#lib/components/icons/Search1.svelte';
	import Users from '#lib/components/icons/Users.svelte';
	import Map from '#lib/components/icons/Map.svelte';
	import type { Team } from '#lib/server/teams.ts';
	import Box from '#lib/components/icons/Box.svelte';
	import ViewList from '#lib/components/icons/ViewList.svelte';
	import Hamburger from '#lib/components/icons/Hamburger.svelte';
	import Recycle from '#lib/components/icons/Recycle.svelte';
	import Edit from '#lib/components/icons/Edit.svelte';
	import UserCircle from '#lib/components/icons/UserCircle.svelte';
	import { onMount } from 'svelte';
	import Inbox from '@lucide/svelte/icons/inbox';
	import Newspaper from '@lucide/svelte/icons/newspaper';
	import IconButton from './IconButton.svelte';
	import MemberAvatar from './MemberAvatar.svelte';
	let { workspace, member, commands, create, admin = false, teams = [] }: { workspace: string; member: string; commands: () => void; create: () => void; admin?: boolean; teams?: Team[] } = $props();
	let dark = $state(false);
	let expanded = $state(false);
	let account: HTMLDetailsElement;
	const groups = [
		{ label: 'Personal', links: [
			{ label: 'Inbox', href: '/inbox', icon: Inbox },
			{ label: 'My Issues', href: '/issues?scope=mine', icon: UserCircle }
		] },
		{ label: 'Workspace', links: [
			{ label: 'All Issues', href: '/issues', icon: ViewList },
			{ label: 'Search', href: '/search', icon: Search1 },
			{ label: 'Triage', href: '/requests', icon: Inbox },
			{ label: 'Projects', href: '/projects', icon: Box },
			{ label: 'Roadmap', href: '/roadmap', icon: Map },
			{ label: 'Updates', href: '/updates', icon: Newspaper },
			{ label: 'Teams', href: '/teams', icon: Users },
			{ label: 'Saved Views', href: '/views', icon: Bookmark },
			{ label: 'Cycles', href: '/cycles', icon: Recycle }
		] }
	];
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

	function current(href: string) {
		const [path, search] = href.split('?');
		if (path === '/issues') {
			if (page.url.pathname.startsWith('/issues/')) return !search;
			const mine = page.url.searchParams.get('scope') === 'mine';
			return page.url.pathname === path && mine === Boolean(search) && (mine || !page.url.searchParams.has('team'));
		}
		return page.url.pathname === path || page.url.pathname.startsWith(path + '/');
	}
</script>

<aside class="workspace-nav" class:expanded>
	<div class="workspace-heading">
		<a class="workspace-brand" href="/issues"><span class="brand-mark">M</span><span>{workspace}</span></a>
		<div class="nav-tools">
			<IconButton label="Commands" aria-keyshortcuts="Meta+K Control+K" onclick={commands}><Search1 size={16} aria-hidden="true" /></IconButton>
			<IconButton class="nav-compose" label="New issue" aria-keyshortcuts="C" onclick={create}><Edit size={16} aria-hidden="true" /></IconButton>
			<IconButton class="nav-toggle" label="Workspace navigation" aria-expanded={expanded} aria-controls="workspace-navigation" onclick={() => (expanded = !expanded)}><Hamburger size={17} aria-hidden="true" /></IconButton>
		</div>
	</div>
	<div id="workspace-navigation" class="nav-content">
		<nav aria-label="Workspace">
			{#each groups as group (group.label)}
				<section class="nav-group" aria-label={group.label}>
					<small>{group.label}</small>
					{#each group.links as link (link.href)}
						<a href={link.href} aria-current={current(link.href) ? 'page' : undefined}>
							<link.icon size={15} aria-hidden="true" />{link.label}
						</a>
					{/each}
				</section>
			{/each}
			{#if teams.length}
				<section class="nav-group" aria-label="Your teams">
					<small>Your teams</small>
					{#each teams as team (team.id)}
						<a href={`/teams/${team.id}`} aria-current={page.url.pathname === `/teams/${team.id}` ? 'page' : undefined}>
							<Users size={15} aria-hidden="true" />{team.name}
						</a>
					{/each}
				</section>
			{/if}
		</nav>
		<details class="account-menu" bind:this={account}>
			<summary><MemberAvatar name={member} /><span>{member}</span><ChevronDown size={14} aria-hidden="true" /></summary>
			<div><button aria-pressed={dark} onclick={toggleTheme}>Dark appearance</button><a href="/offline">Offline workspace</a>{#if admin}<a href="/integrations">Integration deliveries</a>{/if}<a href="/design-system">Component gallery</a><form method="POST" action="/logout"><button>Sign out</button></form></div>
		</details>
	</div>
</aside>
