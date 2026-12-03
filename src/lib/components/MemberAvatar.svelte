<script lang="ts">
	import UserCircle from '#lib/components/icons/UserCircle.svelte';
	let { name }: { name?: string | null } = $props();
	const initials = $derived(name?.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase());
</script>

<span class="member-avatar" aria-hidden="true">{#if initials}{initials}{:else}<UserCircle size={13} />{/if}</span>
