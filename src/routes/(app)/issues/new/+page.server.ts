import { createIssueAction } from '#lib/server/issue-actions.ts';
import type { Actions } from './$types';

export const actions: Actions = { create: createIssueAction };
