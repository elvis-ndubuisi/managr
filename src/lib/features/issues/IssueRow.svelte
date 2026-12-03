<script lang="ts">
	import MemberAvatar from '#lib/components/MemberAvatar.svelte';
	import StatusMark from './StatusMark.svelte';
	import type { Snippet } from 'svelte';
	import type { IssueSummary } from '#lib/server/issues.ts';
	import { issueKey, priorityLabels } from './issue';
	let { issue, statusSelect, selection, onpreview }: { issue: IssueSummary; statusSelect: Snippet<[IssueSummary]>; selection?: Snippet<[IssueSummary]>; onpreview?: () => void } = $props();
</script>

<div class="issue-row">
		{@render selection?.(issue)}
	<span class="status-control" title={`Change status for ${issueKey(issue)}`}>
		<StatusMark status={issue.status} />
		{@render statusSelect(issue)}
	</span>
	{#if onpreview}<button class="preview-link issue-name" onclick={onpreview}><span class="issue-key">{issueKey(issue)}</span><span>{issue.title}</span></button>
	{:else}<a data-issue-link href={`/issues/${issue.id}`} class="issue-name"><span class="issue-key">{issueKey(issue)}</span><span>{issue.title}</span></a>{/if}
	<div class="issue-row-meta">
		{#if issue.projectTitle}<span class="tag">{issue.projectTitle}</span>{/if}
		{#each issue.labels.slice(0, 2) as label}<span class="tag issue-label">{label}</span>{/each}
		{#if issue.priority !== 'none'}<span class={`priority ${issue.priority}`}>{priorityLabels[issue.priority]}</span>{/if}
		<span class="assignee" title={issue.assigneeName ?? 'Unassigned'}><MemberAvatar name={issue.assigneeName} /><span class="visually-hidden">{issue.assigneeName ?? 'Unassigned'}</span></span>
	</div>
</div>
