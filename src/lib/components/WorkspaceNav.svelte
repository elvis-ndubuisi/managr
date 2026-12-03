<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Search from '@lucide/svelte/icons/search';
	import UsersRound from '@lucide/svelte/icons/users-round';
	import Map from '@lucide/svelte/icons/map';
	import type { Team } from '#lib/server/teams.ts';
	import Folder from '@lucide/svelte/icons/folder';
	import List from '@lucide/svelte/icons/list';
	import Menu from '@lucide/svelte/icons/menu';
	import Repeat2 from '@lucide/svelte/icons/repeat-2';
	import SquarePen from '@lucide/svelte/icons/square-pen';
	import UserRound from '@lucide/svelte/icons/user-round';
	import { onMount } from 'svelte';
	import IconButton from './IconButton.svelte';
	import MemberAvatar from './MemberAvatar.svelte';
	let { workspace, member, commands, create, teams = [] }: { workspace: string; member: string; commands: () => void; create: () => void; teams?: Team[] } = $props();
	let dark = $state(false);
	let expanded = $state(false);
	let account: HTMLDetailsElement;
	const groups = [
		{ label: 'Personal', links: [
			{ label: 'My Issues', href: '/issues?scope=mine', icon: UserRound }
		] },
		{ label: 'Workspace', links: [
			{ label: 'All Issues', href: '/issues', icon: List },
			{ label: 'Projects', href: '/projects', icon: Folder },
			{ label: 'Roadmap', href: '/roadmap', icon: Map },
			{ label: 'Teams', href: '/teams', icon: UsersRound },
			{ label: 'Saved Views', href: '/views', icon: Bookmark },
			{ label: 'Cycles', href: '/cycles', icon: Repeat2 }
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
			<IconButton label="Commands" aria-keyshortcuts="Meta+K Control+K" onclick={commands}><Search size={16} aria-hidden="true" /></IconButton>
			<IconButton class="nav-compose" label="New issue" aria-keyshortcuts="C" onclick={create}><SquarePen size={16} aria-hidden="true" /></IconButton>
			<IconButton class="nav-toggle" label="Workspace navigation" aria-expanded={expanded} aria-controls="workspace-navigation" onclick={() => (expanded = !expanded)}><Menu size={17} aria-hidden="true" /></IconButton>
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
						<a href={`/issues?team=${team.id}`} aria-current={page.url.pathname === '/issues' && page.url.searchParams.get('team') === team.id && page.url.searchParams.get('scope') !== 'mine' ? 'page' : undefined}>
							<UsersRound size={15} aria-hidden="true" />{team.name}
						</a>
					{/each}
				</section>
			{/if}
		</nav>
		<details class="account-menu" bind:this={account}>
			<summary><MemberAvatar name={member} /><span>{member}</span><ChevronDown size={14} aria-hidden="true" /></summary>
			<div><button aria-pressed={dark} onclick={toggleTheme}>Dark appearance</button><a href="/design-system">Component gallery</a><form method="POST" action="/logout"><button>Sign out</button></form></div>
		</details>
	</div>
</aside>
