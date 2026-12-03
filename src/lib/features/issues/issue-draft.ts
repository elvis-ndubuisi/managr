import type { IssuePriority, IssueStatus } from './issue';

export type IssueDraft = {
	title: string;
	teamId: string;
	description: string;
	status: IssueStatus;
	priority: IssuePriority;
	assigneeId: string;
	labels: string;
	estimate: string;
	projectId: string;
	milestoneId: string;
	cycleId: string;
};

export function newIssueDraft(defaults: Partial<IssueDraft> = {}): IssueDraft {
	return {
		title: '', teamId: '', description: '', status: 'backlog', priority: 'none', assigneeId: '', labels: '',
		estimate: '', projectId: '', milestoneId: '', cycleId: '', ...defaults
	};
}

export type ComposerOptions = {
	defaults?: Partial<IssueDraft>;
	parent?: { id: string; title: string };
};

export type IssueComposerState = {
	draft: IssueDraft;
	children: { key: string; draft: IssueDraft }[];
	editingChild: string | null;
	defaults: Partial<IssueDraft>;
	parent: ComposerOptions['parent'];
	returnTo: string;
	createMore: boolean;
	saving: boolean;
};

export function resetIssueDraft(state: IssueComposerState) {
	state.draft = newIssueDraft(state.defaults);
	state.children = [];
	state.editingChild = null;
}
