<script lang="ts">
	import { enhance } from '$app/forms';
	import Markdown from '#lib/components/Markdown.svelte';
	import type { getIssueThread } from '#lib/server/issue-thread.ts';

	type Thread = Awaited<ReturnType<typeof getIssueThread>>;
	type Comment = Thread['comments'][number];
	let { comments, activity }: Thread = $props();
	let replyingTo = $state<string | null>(null);
	let posting = $state(false);
	let children = $derived.by(() => {
		const groups = new Map<string | null, Comment[]>();
		for (const comment of comments) {
			const group = groups.get(comment.parentId) ?? [];
			group.push(comment);
			groups.set(comment.parentId, group);
		}
		return groups;
	});
	const formatter = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
</script>

{#snippet composer(parentId: string | null)}
	<form method="POST" action="?/comment" class="form-stack comment-composer" use:enhance={() => {
		posting = true;
		return async ({ result, update }) => {
			try { await update(); if (result.type === 'success') replyingTo = null; } finally { posting = false; }
		};
	}}>
		{#if parentId}<input type="hidden" name="parentId" value={parentId} />{/if}
		<label><span class="visually-hidden">{parentId ? 'Write a reply' : 'Write a comment'}</span><textarea name="body" maxlength="10000" placeholder={parentId ? 'Leave a reply…' : 'Leave a comment…'} required rows="2"></textarea></label>
		<div class="form-actions">
			{#if parentId}<button class="button secondary" type="button" onclick={() => (replyingTo = null)}>Cancel</button>{/if}
			<button class="button primary" disabled={posting}>{parentId ? 'Post reply' : 'Post comment'}</button>
		</div>
	</form>
{/snippet}

{#snippet commentList(parentId: string | null, depth: number)}
	{#each children.get(parentId) ?? [] as comment (comment.id)}
		<article class="comment" class:nested={depth > 0}>
			<header><strong>{comment.author ?? 'Former member'}</strong><time datetime={comment.createdAt.toISOString()}>{formatter.format(comment.createdAt)} UTC</time></header>
			<Markdown text={comment.body} />
			{#if replyingTo === comment.id}{@render composer(comment.id)}
			{:else}<button type="button" class="text-button" onclick={() => (replyingTo = comment.id)}>Reply</button>{/if}
			{@render commentList(comment.id, depth + 1)}
		</article>
	{/each}
{/snippet}

<section class="surface issue-thread issue-activity" aria-labelledby="activity-heading">
	<h2 id="activity-heading">Activity</h2>
	{#each activity as entry (entry.id)}
		<article class="comment activity-entry">
			<header><strong>{entry.actor ?? 'Managr'}</strong><time datetime={entry.createdAt.toISOString()}>{formatter.format(entry.createdAt)} UTC</time></header>
			<ul class="change-list">
				{#each entry.changes as change}<li>{change.field}{#if change.from !== undefined && change.to !== undefined} <span>{change.from} → {change.to}</span>{/if}</li>{/each}
			</ul>
		</article>
	{/each}
	{@render commentList(null, 0)}
	{@render composer(null)}
</section>
