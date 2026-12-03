<script lang="ts">
	let { id, title, closeLabel, onclose }: { id: string; title: string; closeLabel: string; onclose: () => void } = $props();
</script>
<div class="modal-header">
	<h2 {id}>{title}</h2>
	<button class="close-button" type="button" aria-label={closeLabel} onclick={onclose}>×</button>
</div>
