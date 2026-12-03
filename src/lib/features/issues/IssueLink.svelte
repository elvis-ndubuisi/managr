<script lang="ts">
	import { issueKey, statusLabels, type IssueStatus } from './issue';
	let { issue }: { issue: { id: string; number: number; title: string; status: IssueStatus } } = $props();
</script>
<a class="project-issue" href={`/issues/${issue.id}`}>
	<span class={`status-dot ${issue.status}`} aria-label={statusLabels[issue.status]}></span>
	<span class="issue-key">{issueKey(issue)}</span>{issue.title}
</a>
