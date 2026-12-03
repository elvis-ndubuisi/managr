import type { IssuePriority, IssueStatus } from './issue';

export type IssueView = 'list' | 'board';
export const issueScopes = ['mine', 'active', 'backlog'] as const;
export type IssueFilters = {
	team?: string;
	cycle?: string;
	scope?: (typeof issueScopes)[number];
	status?: IssueStatus;
	priority?: IssuePriority;
	project?: string;
	assignee?: string;
	label?: string;
};

export function issueViewHref(view: IssueView, filters: IssueFilters, saved?: string) {
	const query = new URLSearchParams();
	for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
	if (view === 'board' || saved) query.set('view', view);
	if (saved) { query.set('saved', saved); query.set('override', '1'); }
	return query.size ? `/issues?${query}` : '/issues';
}

export const viewVisibilities = ['personal', 'team', 'workspace'] as const;
export type ViewVisibility = (typeof viewVisibilities)[number];
export function savedViewHref(id: string) {
	return `/issues?saved=${id}`;
}
