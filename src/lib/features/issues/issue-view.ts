import type { IssuePriority, IssueStatus } from './issue';

export type IssueView = 'list' | 'board';
export type IssueFilters = {
	status?: IssueStatus;
	priority?: IssuePriority;
	project?: string;
	assignee?: string;
	label?: string;
};

export function issueViewHref(view: IssueView, filters: IssueFilters) {
	const query = new URLSearchParams(Object.entries(filters));
	if (view === 'board') query.set('view', view);
	return query.size ? `/issues?${query}` : '/issues';
}
