<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IssueSummary } from '#lib/server/issues.ts';
	import { issueKey, priorityLabels } from './issue';
	let { issue, statusSelect, onpreview }: { issue: IssueSummary; statusSelect: Snippet<[IssueSummary]>; onpreview?: () => void } = $props();
</script>

<div class="board-card-content">
	<div class="board-card-top"><span class="issue-key">{issueKey(issue)}</span><span class={`priority ${issue.priority}`}>{issue.priority === 'none' ? '' : priorityLabels[issue.priority]}</span></div>
	{#if onpreview}<button class="preview-link board-card-title" onclick={onpreview}>{issue.title}</button>
	{:else}<a href={`/issues/${issue.id}`} class="board-card-title">{issue.title}</a>{/if}
	{#if issue.projectTitle || issue.labels.length}<div class="tag-list">{#if issue.projectTitle}<span class="tag">{issue.projectTitle}</span>{/if}{#each issue.labels as label}<span class="tag issue-label">{label}</span>{/each}</div>{/if}
	<div class="board-card-bottom"><span class="assignee">{issue.assigneeName ?? 'Unassigned'}</span>{@render statusSelect(issue)}</div>
</div>
