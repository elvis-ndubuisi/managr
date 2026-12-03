<script lang="ts">
	import MemberAvatar from '#lib/components/MemberAvatar.svelte';
	import StatusMark from './StatusMark.svelte';
	import type { Snippet } from 'svelte';
	import type { IssueSummary } from '#lib/server/issues.ts';
	import { issueKey, priorityLabels } from './issue';
	let { issue, statusSelect, selection, onpreview }: { issue: IssueSummary; statusSelect: Snippet<[IssueSummary]>; selection?: Snippet<[IssueSummary]>; onpreview?: () => void } = $props();
</script>

<div class="board-card-content">
	<div class="board-card-top">
		{@render selection?.(issue)}
		<span class="issue-key">{issueKey(issue)}</span>
		<span class="assignee" title={issue.assigneeName ?? 'Unassigned'}>
			<MemberAvatar name={issue.assigneeName} />
			<span class="visually-hidden">{issue.assigneeName ?? 'Unassigned'}</span>
		</span>
	</div>
	<div class="board-card-subject">
		<span class="status-control" title={`Change status for ${issueKey(issue)}`}>
			<StatusMark status={issue.status} />
			{@render statusSelect(issue)}
		</span>
		{#if onpreview}<button class="preview-link board-card-title" onclick={onpreview}>{issue.title}</button>
		{:else}<a data-issue-link href={`/issues/${issue.id}`} class="board-card-title">{issue.title}</a>{/if}
	</div>
	{#if issue.projectTitle || issue.labels.length || issue.priority !== 'none'}
		<div class="tag-list">
			{#if issue.priority !== 'none'}<span class={`priority ${issue.priority}`}>{priorityLabels[issue.priority]}</span>{/if}
			{#each issue.labels as label}<span class="tag issue-label">{label}</span>{/each}
			{#if issue.projectTitle}<span class="tag">{issue.projectTitle}</span>{/if}
		</div>
	{/if}
</div>
