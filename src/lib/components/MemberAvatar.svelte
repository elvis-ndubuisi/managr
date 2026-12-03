<script lang="ts">
	import UserRound from '@lucide/svelte/icons/user-round';
	let { name }: { name?: string | null } = $props();
	const initials = $derived(name?.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase());
</script>

<span class="member-avatar" aria-hidden="true">{#if initials}{initials}{:else}<UserRound size={13} />{/if}</span>
