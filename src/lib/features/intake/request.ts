export const requestTypes = ['bug', 'feature', 'feedback', 'other'] as const;
export const requestOutcomes = ['new', 'needs_information', 'accepted', 'duplicate', 'declined'] as const;
export const requestTypeLabels = { bug: 'Bug report', feature: 'Feature request', feedback: 'Feedback', other: 'Other' };
export const requestOutcomeLabels = {
	new: 'New', needs_information: 'Needs information', accepted: 'Accepted', duplicate: 'Duplicate', declined: 'Declined'
};
export const requestActivityLabels = { ...requestOutcomeLabels, submitted: 'Submitted', rerouted: 'Rerouted', information_added: 'Information added' };
