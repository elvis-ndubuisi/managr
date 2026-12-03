export const issueStatuses = ['backlog', 'todo', 'in_progress', 'done'] as const;
export const issuePriorities = ['none', 'low', 'medium', 'high', 'urgent'] as const;

export type IssueStatus = (typeof issueStatuses)[number];
export type IssuePriority = (typeof issuePriorities)[number];

export const statusLabels: Record<IssueStatus, string> = {
	backlog: 'Backlog', todo: 'Todo', in_progress: 'In Progress', done: 'Done'
};

export const priorityLabels: Record<IssuePriority, string> = {
	none: 'No priority', low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent'
};

export function issueKey(issue: { number: number }) {
	return `MNG-${issue.number}`;
}
