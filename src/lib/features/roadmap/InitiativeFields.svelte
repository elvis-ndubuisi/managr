<script lang="ts">
	import PlanningFields from '#lib/features/projects/PlanningFields.svelte';
	import { initiativeStatusLabels, initiativeStatuses, type InitiativeStatus } from '#lib/features/projects/planning.ts';

	let { entry, members }: { entry?: { title: string; description: string; targetDate: string | null; status: InitiativeStatus; ownerId: string | null; owner: string | null }; members: { id: string; name: string }[] } = $props();
</script>

<PlanningFields {entry} />
<div class="field-grid">
	<label>Initiative status<select name="status" value={entry?.status ?? 'proposed'}>
		{#each initiativeStatuses as status}<option value={status}>{initiativeStatusLabels[status]}</option>{/each}
	</select></label>
	<label>Owner<select name="ownerId" value={entry?.ownerId ?? ''}>
		<option value="">Unassigned</option>
		{#if entry?.ownerId && !members.some(({ id }) => id === entry?.ownerId)}<option value={entry.ownerId}>{entry.owner ?? 'Former coworker'}</option>{/if}
		{#each members as member (member.id)}<option value={member.id}>{member.name}</option>{/each}
	</select></label>
</div>
