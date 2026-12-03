import { z } from 'zod';

const slackId = z.string().regex(/^[A-Z][A-Z0-9]{2,30}$/);
const numericId = z.string().regex(/^\d{1,20}$/);
const config = z.object({
	slack: z.object({
		workspace: slackId,
		domain: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
		channels: z.record(slackId, z.guid())
	}).optional(),
	github: z.object({ installation: numericId, repositories: z.array(numericId).min(1) }).optional()
});

export const providerConfigSchema = z.string().default('').transform((value, context) => {
	if (!value) return {};
	try { return JSON.parse(value) as unknown; }
	catch {
		context.addIssue({ code: 'custom', message: 'Use a valid JSON object for integration settings.' });
		return z.NEVER;
	}
}).pipe(config);

export { slackId };
