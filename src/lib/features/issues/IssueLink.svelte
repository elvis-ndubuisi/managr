<script lang="ts">
	import StatusMark from './StatusMark.svelte';
	import { issueKey, type IssueStatus } from './issue';
	let { issue }: { issue: { id: string; number: number; title: string; status: IssueStatus } } = $props();
</script>
<a class="project-issue" href={`/issues/${issue.id}`}>
	<StatusMark status={issue.status} labeled />
	<span class="issue-key">{issueKey(issue)}</span>{issue.title}
</a>
