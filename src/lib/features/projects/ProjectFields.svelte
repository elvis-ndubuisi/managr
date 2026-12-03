<script lang="ts">
	import { untrack } from 'svelte';
	import PlanningFields from './PlanningFields.svelte';
	import { projectStatuses, projectStatusLabels, type ProjectStatus } from './planning';

	type Entry = { title: string; description: string; targetDate: string | null; status: ProjectStatus; startDate: string | null; leadTeamId: string; leadId: string | null; leadName: string | null };
	let { entry, teams, members, participants = [] }: {
		entry?: Entry;
		teams: { id: string; name: string; isDefault: boolean }[];
		members: { id: string; name: string }[];
		participants?: { id: string }[];
	} = $props();
	let selectedLead = $state('');
	let contributors = $state(untrack(() => participants.filter(({ id }) => id !== entry?.leadTeamId).map(({ id }) => id)));

	function chooseContributor(id: string, checked: boolean) {
		contributors = checked ? [...contributors, id] : contributors.filter((teamId) => teamId !== id);
	}
</script>

<PlanningFields {entry} />
<div class="field-grid">
	<label>Start date<input name="startDate" type="date" value={entry?.startDate ?? ''} /></label>
	<label>Project status<select name="status" value={entry?.status ?? 'planned'}>
		{#each projectStatuses as status}<option value={status}>{projectStatusLabels[status]}</option>{/each}
	</select></label>
	<label>Lead team<select name="leadTeamId" required value={selectedLead || entry?.leadTeamId || teams.find(({ isDefault }) => isDefault)?.id}
		onchange={(event) => (selectedLead = event.currentTarget.value)}>
		{#each teams as team (team.id)}<option value={team.id}>{team.name}</option>{/each}
	</select></label>
	<label>Project lead<select name="leadId" value={entry?.leadId ?? ''}>
		<option value="">Unassigned</option>
		{#if entry?.leadId && !members.some(({ id }) => id === entry?.leadId)}<option value={entry.leadId}>{entry.leadName ?? 'Former coworker'}</option>{/if}
		{#each members as member (member.id)}<option value={member.id}>{member.name}</option>{/each}
	</select></label>
</div>
{#if teams.length > 1}
	<fieldset class="planning-checks">
		<legend>Contributing teams</legend>
		{#each teams as team (team.id)}
			{@const lead = team.id === (selectedLead || entry?.leadTeamId || teams.find(({ isDefault }) => isDefault)?.id)}
			<label class="check-label"><input type="checkbox" name="teamIds" value={team.id}
				checked={lead || contributors.includes(team.id)} disabled={lead}
				onchange={(event) => chooseContributor(team.id, event.currentTarget.checked)} /> {team.name}{lead ? ' (lead)' : ''}</label>
		{/each}
	</fieldset>
{/if}
