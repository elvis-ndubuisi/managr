<script lang="ts">
	import Circle from '@lucide/svelte/icons/circle';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';
	import CircleDot from '@lucide/svelte/icons/circle-dot';
	import { statusLabels, type IssueStatus } from './issue';
	let { status, labeled = false }: { status: IssueStatus; labeled?: boolean } = $props();
	const icons = { backlog: CircleDashed, todo: Circle, in_progress: CircleDot, done: CircleCheck };
	const Icon = $derived(icons[status]);
</script>

<Icon class={`status-mark ${status}`} size={15} aria-hidden={!labeled} aria-label={labeled ? statusLabels[status] : undefined} />
