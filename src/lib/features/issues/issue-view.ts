import type { IssuePriority, IssueStatus } from './issue';

export type IssueView = 'list' | 'board';
export const issueScopes = ['mine', 'active', 'backlog'] as const;
export type IssueFilters = {
	team?: string;
	scope?: (typeof issueScopes)[number];
	status?: IssueStatus;
	priority?: IssuePriority;
	project?: string;
	assignee?: string;
	label?: string;
};

export function issueViewHref(view: IssueView, filters: IssueFilters) {
	const query = new URLSearchParams();
	for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
	if (view === 'board') query.set('view', view);
	return query.size ? `/issues?${query}` : '/issues';
}
