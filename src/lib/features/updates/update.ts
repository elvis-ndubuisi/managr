export const updateHealth = ['on_track', 'at_risk', 'off_track'] as const;
export const healthLabels = { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track' };
export type ProgressSnapshot = { total: number; completed: number; estimated: number; completedEstimate: number };
