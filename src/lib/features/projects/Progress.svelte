<script lang="ts">
	import { progressPercent } from './progress';
	let { completed, total, title }: { completed: number; total: number; title: string } = $props();
	let percent = $derived(progressPercent(completed, total));
</script>

<div class="progress-summary"><span>{completed} of {total} complete</span><strong>{percent}%</strong></div>
<progress class="project-progress" aria-label={`${title} progress`} max="100" value={percent}></progress>
