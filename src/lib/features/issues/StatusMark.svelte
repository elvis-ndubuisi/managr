<script lang="ts">
	import Circle from '#lib/components/icons/Circle.svelte';
	import Check1 from '#lib/components/icons/Check1.svelte';
	import Loader from '#lib/components/icons/Loader.svelte';
	import Status1 from '#lib/components/icons/Status1.svelte';
	import { statusLabels, type IssueStatus } from './issue';
	let { status, labeled = false }: { status: IssueStatus; labeled?: boolean } = $props();
	const icons = { backlog: Loader, todo: Circle, in_progress: Status1, done: Check1 };
	const Icon = $derived(icons[status]);
</script>

<Icon class={`status-mark ${status}`} size={15} aria-hidden={!labeled} aria-label={labeled ? statusLabels[status] : undefined} />
