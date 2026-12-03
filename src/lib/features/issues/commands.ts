import { createContext } from 'svelte';
import type { ComposerOptions, IssueComposerState } from './issue-draft';

export const [getWorkspaceCommands, setWorkspaceCommands] = createContext<{
	open: () => void;
	create: (options?: ComposerOptions) => void;
	composer: IssueComposerState;
	dismissComposer: () => void;
	collapseComposer: () => void;
	issueSaved: (id: string, keepOpen: boolean) => Promise<void>;
}>();
