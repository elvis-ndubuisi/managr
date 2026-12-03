import { createContext } from 'svelte';

export const [getWorkspaceCommands, setWorkspaceCommands] = createContext<{ open: () => void; create: () => void }>();
