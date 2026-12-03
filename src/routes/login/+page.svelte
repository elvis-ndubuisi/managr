<script lang="ts">
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import SignInPanel from '#lib/components/SignInPanel.svelte';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Sign in · Managr</title></svelte:head>

<main class="login-page">
	<SignInPanel>
		{#snippet action()}
		<form method="POST">
			<button class="button primary" disabled={!data.googleConfigured}>Continue with Google</button>
		</form>
		{/snippet}
		{#snippet feedback()}
		{#if form?.message || data.signInFailed || !data.googleConfigured}
			<FormFeedback message={form?.message ?? (data.signInFailed ? 'Sign-in failed. Use an approved company account or contact the workspace owner.' : 'Google sign-in has not been configured for this environment.')} />
		{/if}
		{/snippet}
	</SignInPanel>
</main>
