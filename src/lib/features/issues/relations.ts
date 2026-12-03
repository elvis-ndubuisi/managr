export const relationLabels = {
	parent: 'Parent issue',
	child: 'Sub-issue',
	blocks: 'Blocks',
	blocked_by: 'Blocked by',
	duplicates: 'Duplicates',
	duplicated_by: 'Duplicated by'
} as const;

export type RelationDirection = keyof typeof relationLabels;
