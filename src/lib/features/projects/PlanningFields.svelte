<script lang="ts">
	let { entry }: { entry?: { title: string; description: string; targetDate: string | null } } = $props();
</script>

<label>Title <input name="title" value={entry?.title ?? ''} maxlength="160" required /></label>
<label>Description <textarea name="description" rows="4" maxlength="10000">{entry?.description ?? ''}</textarea></label>
<label>Target date <input name="targetDate" type="date" value={entry?.targetDate ?? ''} /></label>
