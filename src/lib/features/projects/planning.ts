export const projectStatuses = ['backlog', 'planned', 'in_progress', 'completed', 'canceled'] as const;
export type ProjectStatus = (typeof projectStatuses)[number];

export const projectStatusLabels: Record<ProjectStatus, string> = {
	backlog: 'Backlog', planned: 'Planned', in_progress: 'In Progress', completed: 'Completed', canceled: 'Canceled'
};

export const initiativeStatuses = ['proposed', 'planned', 'active', 'completed', 'canceled'] as const;
export type InitiativeStatus = (typeof initiativeStatuses)[number];

export const initiativeStatusLabels: Record<InitiativeStatus, string> = {
	proposed: 'Proposed', planned: 'Planned', active: 'Active', completed: 'Completed', canceled: 'Canceled'
};
