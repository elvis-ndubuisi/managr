import { defineEnvVars } from '@sveltejs/kit/env';
import { z } from 'zod';
import { providerConfigSchema } from '#lib/server/provider-config.ts';

const required = z.string().min(1);
const optional = z.string().default('');

export const variables = defineEnvVars({
	DATABASE_URL: { description: 'The database connection string.', schema: required },
	ORIGIN: {
		description: 'The app origin (base URL), e.g. `http://localhost:5173`.', schema: required
	},
	BETTER_AUTH_SECRET: {
		description: 'Secret used to sign tokens. For production use 32 characters generated with high entropy. See [Better Auth installation](https://www.better-auth.com/docs/installation).',
		schema: required
	},
	GOOGLE_CLIENT_ID: {
		description: 'Google OAuth web client ID.',
		schema: optional
	},
	GOOGLE_CLIENT_SECRET: {
		description: 'Google OAuth web client secret.',
		schema: optional
	},
	APPROVED_EMAILS: {
		description: 'Comma-separated verified Google email addresses allowed into Managr.',
		schema: optional
	},
	WORKSPACE_ADMIN_EMAILS: {
		description: 'Approved email addresses allowed to manage team settings.',
		schema: optional.refine((value) => value.split(/[,\n]/).map((email) => email.trim()).filter(Boolean)
			.every((email) => z.email().safeParse(email).success), 'Enter comma-separated email addresses.')
	},
	MANAGR_PROVIDERS: { description: 'Approved Slack channels and GitHub installation and repositories.', schema: providerConfigSchema },
	SLACK_SIGNING_SECRET: { description: 'Signing secret for the Managr Slack app.', schema: optional },
	SLACK_BOT_TOKEN: { description: 'Optional bot token for replying to an explicitly captured Slack message.', schema: optional },
	GITHUB_WEBHOOK_SECRET: { description: 'GitHub App webhook signing secret.', schema: optional },
	PROVIDER_JOB_SECRET: { description: 'Bearer secret for processing pending integration deliveries.', schema: optional },
	CYCLE_JOB_SECRET: {
		description: 'Optional bearer secret for the scheduled cycle rollover job.',
		schema: optional
	}
});
