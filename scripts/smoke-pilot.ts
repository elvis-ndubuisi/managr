import { createHmac, randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { betterAuth } from 'better-auth/minimal';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { testUtils } from 'better-auth/plugins';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { chromium, type Page } from 'playwright';
import { expect } from 'playwright/test';
import postgres from 'postgres';
import WebSocket from 'ws';
import * as schema from '../src/lib/server/db/schema';

const defaultUrl = process.env.DATABASE_URL;
if (!defaultUrl || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(defaultUrl).hostname)) {
	throw new Error('The pilot smoke test requires a local Postgres DATABASE_URL.');
}

const databaseName = `managr_pilot_${randomUUID().replaceAll('-', '')}`;
const admin = postgres(defaultUrl, { max: 1 });
const dbUrl = new URL(defaultUrl);
dbUrl.pathname = `/${databaseName}`;
const port = process.env.MANAGR_SMOKE_PORT ?? '4178';
const productionSmoke = process.env.MANAGR_SMOKE_PRODUCTION === '1';
const origin = `http://127.0.0.1:${port}`;
const secret = randomUUID() + randomUUID();
const cycleSecret = randomUUID() + randomUUID();
const providerSecret = randomUUID() + randomUUID();
const slackSecret = randomUUID();
const ghSecret = randomUUID();
const designerEmail = 'designer@example.com';
const founderEmail = 'founder@example.com';

async function stopServer(child: ReturnType<typeof Bun.spawn> | undefined) {
	if (!child || child.exitCode !== null) return;
	child.kill();
	const force = setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 12_000);
	try { await child.exited; } finally { clearTimeout(force); }
}

async function captureThemes(page: Page, name: string) {
	const directory = process.env.MANAGR_VISUAL_DIR;
	if (!directory) return;
	const selected = await page.evaluate(() => document.documentElement.dataset.theme);
	for (const theme of ['light', 'dark']) {
		await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
		await page.screenshot({ path: `${directory}/${name}-${theme}.png`, timeout: 30_000 });
	}
	await page.evaluate((value) => {
		if (value) document.documentElement.dataset.theme = value;
		else delete document.documentElement.dataset.theme;
	}, selected);
}

await admin`create database ${admin(databaseName)}`;
const sql = postgres(dbUrl.toString(), { max: 1 });
const app = drizzle(sql, { schema });
let server: ReturnType<typeof Bun.spawn> | undefined;
let peer: ReturnType<typeof Bun.spawn> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;

try {
	const legacyMigrations = await mkdtemp(join(tmpdir(), 'managr-migrations-'));
	try {
		const journal = JSON.parse(await readFile('drizzle/meta/_journal.json', 'utf8'));
		journal.entries = journal.entries.slice(0, 3);
		await mkdir(join(legacyMigrations, 'meta'));
		await writeFile(join(legacyMigrations, 'meta/_journal.json'), JSON.stringify(journal));
		for (const { tag } of journal.entries) await cp(`drizzle/${tag}.sql`, join(legacyMigrations, `${tag}.sql`));
		await migrate(app, { migrationsFolder: legacyMigrations });
	} finally {
		await rm(legacyMigrations, { recursive: true, force: true });
	}
	const [{ id: legacyWorkspace }] = await sql`insert into workspaces (slug, name) values ('migration-fixture', 'Legacy') returning id`;
	const [{ id: legacyProject }] = await sql`insert into projects (workspace_id, title, target_date)
		values (${legacyWorkspace}, 'Existing project', '2026-12-18') returning id`;
	const [{ id: legacyCycle }] = await sql`insert into cycles (workspace_id, number, starts_at, ends_at, closed_at)
		values (${legacyWorkspace}, 1, now() - interval '3 weeks', now() - interval '1 week', now() - interval '1 week') returning id`;
	const [{ id: legacyMilestone }] = await sql`insert into milestones (workspace_id, project_id, title)
		values (${legacyWorkspace}, ${legacyProject}, 'Existing milestone') returning id`;
	const [{ id: legacyIssue, number: legacyNumber }] = await sql`insert into issues (workspace_id, project_id, milestone_id, cycle_id, title)
		values (${legacyWorkspace}, ${legacyProject}, ${legacyMilestone}, ${legacyCycle}, 'Existing issue') returning id, number`;
	await sql`insert into cycle_schedules (workspace_id, cadence_days) values (${legacyWorkspace}, 14)`;
	await migrate(app, { migrationsFolder: 'drizzle' });
	const [{ id: legacyTeam }] = await sql`select id from teams where workspace_id = ${legacyWorkspace} and is_default`;
	expect(await sql`select team_id, project_id, milestone_id, cycle_id, number from issues where id = ${legacyIssue}`).toEqual([{
		team_id: legacyTeam, project_id: legacyProject, milestone_id: legacyMilestone, cycle_id: legacyCycle, number: legacyNumber
	}]);
	expect(await sql`select lead_team_id, status, target_date::text from projects where id = ${legacyProject}`).toEqual([{
		lead_team_id: legacyTeam, status: 'planned', target_date: '2026-12-18'
	}]);
	expect(await sql`select team_id from cycle_schedules where workspace_id = ${legacyWorkspace}`).toEqual([{ team_id: legacyTeam }]);
	const testAuth = betterAuth({ baseURL: origin, secret, database: drizzleAdapter(app, { provider: 'pg' }), plugins: [testUtils()] });
	const { test } = await testAuth.$context;
	const founder = await test.saveUser(test.createUser({ email: founderEmail, name: 'Founder', emailVerified: true }));
	const designer = await test.saveUser(test.createUser({ email: designerEmail, name: 'Designer', emailVerified: true }));
	const visitor = await test.saveUser(test.createUser({ email: 'removed@example.com', name: 'Former coworker', emailVerified: true }));

	const [{ id: defaultTeamId }] = await sql`select t.id from teams t join workspaces w on w.id = t.workspace_id where w.slug = 'managr' and t.is_default`;
	const appEnvironment = {
		...process.env, HOST: '127.0.0.1', PORT: port, DATABASE_URL: dbUrl.toString(), ORIGIN: origin, BETTER_AUTH_SECRET: secret,
		APPROVED_EMAILS: `${founderEmail},${designerEmail}`, GOOGLE_CLIENT_ID: 'pilot-test-client', GOOGLE_CLIENT_SECRET: 'fixture-unused',
		WORKSPACE_ADMIN_EMAILS: founderEmail, CYCLE_JOB_SECRET: cycleSecret, PROVIDER_JOB_SECRET: providerSecret,
		SLACK_SIGNING_SECRET: slackSecret, GITHUB_WEBHOOK_SECRET: ghSecret,
		MANAGR_PROVIDERS: JSON.stringify({ slack: { workspace: 'TEAM123', domain: 'managr-fixture', channels: { CHAN123: defaultTeamId } },
			github: { installation: '10', repositories: ['20'] } })
	};
	server = Bun.spawn(productionSmoke ? ['node', 'server.js'] : ['bun', 'run', 'dev', '--host', '127.0.0.1', '--port', port, '--strictPort', '--bypass-lock'], {
		env: appEnvironment, stdout: 'inherit', stderr: 'inherit'
	});

	for (let attempt = 0; attempt < 240; attempt += 1) {
		if (server.exitCode !== null) throw new Error('The Managr dev server stopped before the browser test.');
		if (await fetch(`${origin}/login`).then((response) => response.ok).catch(() => false)) break;
		if (attempt === 239) throw new Error('Managr did not start at the smoke-test origin.');
		await Bun.sleep(250);
	}

	browser = await chromium.launch({ channel: process.env.MANAGR_CHROME_CHANNEL });
	const context = await browser.newContext({ baseURL: origin, viewport: { width: 1360, height: 900 } });
	context.setDefaultTimeout(10_000);
	context.setDefaultNavigationTimeout(60_000);
	const page = await context.newPage();
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => {
		if (message.type() === 'warning' && message.text().includes('ownership_invalid_mutation')) errors.push(message.text());
	});
	await page.goto('/issues');
	await expect(page).toHaveURL(`${origin}/login`);
	await captureThemes(page, 'sign-in');
	const oauth = await context.request.post('/login', { headers: { origin, accept: 'text/html' }, form: {}, maxRedirects: 0 });
	expect(oauth.status()).toBe(303);
	expect(new URL(oauth.headers().location).origin).toBe('https://accounts.google.com');
	await context.addCookies(await test.getCookies({ userId: visitor.id, domain: '127.0.0.1' }));
	await page.goto('/projects');
	await expect(page).toHaveURL(`${origin}/login`);
	const rejected = await context.request.post('/issues?/create', { headers: { origin, accept: 'text/html' }, form: { title: 'Unauthorized' }, maxRedirects: 0 });
	expect(rejected.status()).toBe(303);
	expect(rejected.headers().location).toBe('/login');

	await context.addCookies(await test.getCookies({ userId: founder.id, domain: '127.0.0.1' }));
	const gallery = await page.goto('/design-system');
	if (gallery?.status() === 404) {
		console.log('Component gallery unavailable in this checkout. Continuing with workspace tests.');
		await page.goto('/issues');
		await page.locator('[data-interactive]').waitFor();
	} else {
		expect(gallery?.ok()).toBe(true);
		await page.locator('[data-interactive]').waitFor({ timeout: 30_000 });
		await expect.poll(() => page.locator('.gallery img').evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(960);
		const families = page.getByRole('combobox', { name: 'Pattern family' });
		const identifiers = await families.locator('option').allTextContents();
		let nextReference = 1;
		for (const family of identifiers) {
			const range = family.match(/^(\d+)–(\d+)/);
			if (!range) throw new Error('Missing gallery capture range');
			expect(Number(range[1])).toBe(nextReference);
			nextReference = Number(range[2]) + 1;
		}
		expect(nextReference).toBe(449);
		await families.selectOption({ label: identifiers.find((name) => name.endsWith('Issue board'))! });
		await page.getByLabel('Status for Prepare pilot release').selectOption('done');
		await expect(page.locator('.board-column').filter({ has: page.getByRole('heading', { name:'Done', exact:true }) }).getByRole('button', { name:'Prepare pilot release' })).toBeVisible();
		await page.getByRole('button', { name:'Reset example' }).click();
		await expect(page.getByLabel('Status for Prepare pilot release')).toHaveValue('todo');
	}
	await page.locator('.account-menu summary').click();
	await page.getByRole('button', { name: 'Dark appearance' }).click();
	await page.reload();
	await page.locator('[data-interactive]').waitFor();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await page.locator('.account-menu summary').click();
	await page.getByRole('button', { name: 'Dark appearance' }).click();
	await page.goto('/projects');
	await page.locator('[data-interactive]').waitFor();
	await page.getByRole('button', { name: 'New project' }).first().click();
	await page.getByRole('textbox', { name: 'Title' }).fill('Managr Pilot');
	await page.getByRole('button', { name: 'Create project' }).click();
	await expect(page.getByRole('heading', { name: 'Managr Pilot' })).toBeVisible();
	const projectUrl = page.url();
	await page.getByRole('button', { name: 'New milestone' }).click();
	await page.getByRole('textbox', { name: 'Title' }).fill('Local pilot');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Local pilot' })).toBeVisible();

	await page.goto('/projects');
	await page.locator('[data-interactive]').waitFor();
	await page.getByRole('button', { name: 'New project' }).click();
	await page.getByRole('textbox', { name: 'Title' }).fill('Customer Portal');
	await page.getByRole('button', { name: 'Create project' }).click();
	await expect(page.getByRole('heading', { name: 'Customer Portal' })).toBeVisible();
	const secondProjectUrl = page.url();
	console.log('Verifying cycle and issue flows.');
	await page.getByRole('link', { name: 'Cycles', exact: true }).click();
	await page.getByRole('button', { name: 'Start cycles' }).click();
	await expect(page.getByRole('heading', { name: 'Cycle 1' })).toBeVisible();

	await page.keyboard.press('Control+k');
	await expect(page.getByRole('dialog', { name: 'Commands' })).toBeVisible();
	await captureThemes(page, 'commands');
	await page.getByRole('dialog', { name: 'Commands' }).getByRole('button', { name: 'New issue' }).click();
	const issueForm = page.getByRole('dialog', { name: 'New issue' });
	await issueForm.getByLabel('Title').fill('Verify milestone progress');
	await issueForm.getByLabel('Description', { exact: true }).fill('**Expected**\n- The project updates.');
	await issueForm.getByRole('button', { name: 'Preview', exact: true }).click();
	await expect(issueForm.getByText('Expected')).toBeVisible();
	await issueForm.getByLabel('Project', { exact: true }).selectOption({ label: 'Managr Pilot' });
	await issueForm.getByLabel('Milestone').selectOption({ label: 'Local pilot' });
	await issueForm.getByLabel('Assignee').selectOption({ label: 'Designer' });
	await issueForm.getByLabel('Priority').selectOption('high');
	await issueForm.getByLabel('Estimate (points)').fill('5');
	await issueForm.getByLabel('Cycle', { exact: true }).selectOption({ label: 'Cycle 1' });
	await issueForm.getByLabel('Labels').fill('pilot, ux');
	await expect(issueForm.getByLabel('Title')).toHaveValue('Verify milestone progress');
	await captureThemes(page, 'composer');
	const versionForm = { origin, 'x-sveltekit-action': 'true', accept: 'application/json' };
	const rejectedDraft = await context.request.post('/issues?/create', {
		headers: versionForm,
		form: { title: 'Roll back parent', status: 'backlog', priority: 'none', children: JSON.stringify([{ title: '', status: 'backlog', priority: 'none' }]) }
	});
	expect(await rejectedDraft.json()).toMatchObject({ type: 'failure', status: 400 });
	expect(await sql`select id from issues where title = 'Roll back parent'`).toHaveLength(0);

	await issueForm.getByRole('button', { name: 'Add sub-issue' }).click();
	const staged = issueForm.getByRole('region', { name: 'Sub-issue 1 draft' });
	await staged.getByLabel('Title').fill('Prepare release notes');
	await staged.getByLabel('Project', { exact: true }).selectOption('');
	await staged.getByRole('button', { name: 'Finish editing sub-issue' }).click();
	await issueForm.getByRole('button', { name: 'Expand composer' }).click();
	await expect(page).toHaveURL(`${origin}/issues/new`);
	await expect(page.getByLabel('Title')).toHaveValue('Verify milestone progress');
	await expect(page.getByText('Prepare release notes', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Return to dialog' }).click();
	await expect(issueForm.getByLabel('Title')).toHaveValue('Verify milestone progress');
	await expect(issueForm.getByText('Prepare release notes', { exact: true })).toBeVisible();
	await issueForm.getByRole('button', { name: 'Create issue' }).click();
	await expect(page).toHaveURL(`${origin}/cycles`);
	await page.getByRole('link', { name: 'Open issue', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Verify milestone progress' })).toBeVisible();
	const issueUrl = page.url();
	await expect(page.getByRole('region', { name: 'Activity' }).getByText('Sub-issue added', { exact: true })).toBeVisible();
	const properties = page.getByRole('complementary', { name: 'Issue properties' });
	await expect(properties.getByLabel('Assignee').locator('option:checked')).toHaveText('Designer');
	await expect(properties.getByRole('spinbutton', { name: 'Estimate (points)' })).toHaveValue('5');
	await page.getByRole('link', { name: /Sub-issue.*Prepare release notes/ }).click();
	await expect(page.getByRole('link', { name: /Parent issue.*Verify milestone progress/ })).toBeVisible();
	const relatedUrl = page.url();
	await page.getByRole('button', { name: 'Remove parent issue link to Verify milestone progress' }).click();
	await expect(page.getByRole('link', { name: /Parent issue.*Verify milestone progress/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'Link issue' }).click();
	await page.getByLabel('Relationship').selectOption('parent');
	await page.getByLabel('Issue to link').selectOption(new URL(issueUrl).pathname.split('/').at(-1)!);
	await page.getByRole('button', { name: 'Save link' }).click();
	await page.getByRole('link', { name: /Parent issue.*Verify milestone progress/ }).click();
	await expect(page.getByRole('link', { name: /Sub-issue.*Prepare release notes/ })).toBeVisible();

	await page.keyboard.press('c');
	await issueForm.getByLabel('Title').fill('Verify create more');
	await issueForm.getByLabel('Create more').check();
	await issueForm.getByRole('button', { name: 'Create issue' }).click();
	await expect(issueForm.getByLabel('Title')).toHaveValue('');
	await expect(issueForm.getByLabel('Title')).toBeFocused();
	await expect(issueForm.getByLabel('Create more')).toBeChecked();
	await page.keyboard.press('Escape');
	await page.getByRole('link', { name: 'Open issue', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Verify create more' })).toBeVisible();
	await page.getByRole('button', { name: 'Archive', exact: true }).click();
	await page.getByRole('button', { name: 'Archive issue' }).click();
	await expect(page).toHaveURL(`${origin}/issues`);

	await page.goto('/issues');
	await page.locator('[data-interactive]').waitFor();
	await page.getByRole('button', { name: 'Filter', exact: true }).click();
	await page.getByRole('combobox', { name: 'Priority', exact: true }).selectOption('high');
	await captureThemes(page, 'filters');
	await page.getByRole('button', { name: 'Apply filters' }).click();
	await expect(page.getByRole('link', { name: /Prepare release notes/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'Filter', exact: true }).click();
	await page.getByText('Saved views', { exact: true }).last().click();
	await page.getByLabel('View name').fill('High priority');
	await page.getByRole('button', { name: 'Save current view' }).click();
	await expect(page.getByRole('link', { name: 'High priority' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeFocused();
	await page.getByRole('link', { name: 'Saved Views' }).click();
	await expect(page.getByRole('heading', { name: 'Saved Views' })).toBeVisible();
	await page.getByRole('link', { name: 'High priority' }).click();
	await page.getByRole('link', { name: 'Remove priority filter' }).click();
	await expect(page.getByRole('link', { name: /Prepare release notes/ })).toBeVisible();
	await page.getByRole('link', { name: 'Backlog', exact: true }).click();
	await expect(page.getByRole('link', { name: /Prepare release notes/ })).toBeVisible();
	await page.getByRole('link', { name: 'Active', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'No issues in this view' })).toBeVisible();
	await page.getByRole('link', { name: 'My Issues', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'No issues in this view' })).toBeVisible();
	await page.getByRole('link', { name: 'Saved Views' }).click();
	await page.getByRole('link', { name: 'High priority' }).click();
	const filteredIssue = page.getByRole('link', { name: /Verify milestone progress/ });
	await expect(filteredIssue).toBeVisible();
	await page.keyboard.press('j');
	await expect(filteredIssue).toBeFocused();
	await page.getByRole('link', { name: 'Board' }).click();
	const backlog = page.getByRole('region', { name: 'Backlog' });
	const done = page.getByRole('region', { name: 'Done' });
	await backlog.getByRole('article').dragTo(done);
	await expect(done.getByRole('link', { name: 'Verify milestone progress' })).toBeVisible();
	await expect(page.getByRole('status')).toContainText('moved to Done');

	await page.goto(projectUrl);
	await expect(page.getByRole('progressbar', { name: 'Managr Pilot progress' })).toHaveAttribute('value', '100');
	await expect(page.getByRole('progressbar', { name: 'Local pilot progress' })).toHaveAttribute('value', '100');
	await page.goto(secondProjectUrl);
	await page.locator('[data-interactive]').waitFor();
	await expect(page.getByRole('progressbar')).toHaveAttribute('value', '0');
	await page.getByRole('link', { name: 'Cycles', exact: true }).click();
	await page.locator('[data-interactive]').waitFor();
	const closeTrigger = page.getByRole('button', { name: 'Close current cycle' });
	await closeTrigger.click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(closeTrigger).toBeFocused();
	await closeTrigger.click();
	const closeCycle = page.getByRole('dialog', { name: /Close Cycle 1/ });
	const closedId = await closeCycle.locator('[name=id]').inputValue();
	await closeCycle.getByRole('button', { name: 'Close cycle', exact: true }).click();
	await expect(page.getByRole('article', { name: 'Cycle 1' }).getByRole('link', { name: /Verify milestone progress/ })).toBeVisible();
	await expect(page.getByRole('article', { name: 'Cycle 2' }).getByRole('link', { name: /Prepare release notes/ })).toBeVisible();
	const retry = await context.request.post('/cycles?/close', { headers: { origin }, form: { id: closedId } });
	expect(retry.ok()).toBe(true);
	const unauthorizedJob = await context.request.post('/api/jobs/cycles', { headers: { 'content-type': 'application/json' } });
	expect(unauthorizedJob.status()).toBe(401);
	const scheduler = await context.request.post('/api/jobs/cycles', { headers: { authorization: `Bearer ${cycleSecret}`, 'content-type': 'application/json' } });
	expect(scheduler.status()).toBe(204);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Cycle 3' })).toHaveCount(0);
	await sql`update cycles set starts_at = now() - interval '8 days', ends_at = now() - interval '1 day' where number = 2`;
	for (let attempt = 0; attempt < 2; attempt += 1) {
		const dueJob = await context.request.post('/api/jobs/cycles', { headers: { authorization: `Bearer ${cycleSecret}`, 'content-type': 'application/json' } });
		expect(dueJob.status()).toBe(204);
	}
	await page.reload();
	await expect(page.getByRole('article', { name: 'Cycle 3' }).getByRole('link', { name: /Prepare release notes/ })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Cycle 4' })).toHaveCount(0);

	const secondContext = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, isMobile: true });
	secondContext.setDefaultTimeout(10_000);
	secondContext.setDefaultNavigationTimeout(60_000);
	await secondContext.addCookies(await test.getCookies({ userId: designer.id, domain: '127.0.0.1' }));
	const coworker = await secondContext.newPage();
	await coworker.goto(issueUrl);
	await coworker.locator('[data-interactive]').waitFor();
	await coworker.getByRole('button', { name:'Workspace navigation' }).click();
	await expect(coworker.getByRole('link', { name:'Cycles', exact:true })).toBeVisible();
	await coworker.getByRole('button', { name:'Workspace navigation' }).click();
	expect(await coworker.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	await expect(coworker.getByRole('heading', { name: 'Verify milestone progress' })).toBeVisible();
	const mobileProperties = coworker.getByRole('complementary', { name: 'Issue properties' });
	await expect(mobileProperties.getByLabel('Status', { exact: true })).toBeHidden();
	await mobileProperties.locator('summary').click();
	await expect(mobileProperties.getByLabel('Status', { exact: true })).toHaveValue('done');
	const issueId = new URL(issueUrl).pathname.split('/').at(-1)!;
	const [{ version }] = await sql`select version from issues where id = ${issueId}`;
	await mobileProperties.getByRole('combobox', { name: 'Status', exact: true }).selectOption('in_progress');
	await expect(coworker.getByRole('region', { name: 'Activity' }).getByText('Done → In Progress')).toBeVisible();
	await expect(mobileProperties.getByRole('combobox', { name: 'Status', exact: true })).toHaveValue('in_progress');
	const staleEdit = await context.request.post(issueUrl + '?/property', {
		headers: versionForm,
		form: { version: String(version), property: 'status', value: 'todo' }
	});
	expect(await staleEdit.json()).toMatchObject({ type: 'failure', status: 409 });
	await coworker.getByRole('button', { name: 'Edit description' }).click();
	await coworker.getByLabel('Description', { exact: true }).fill('**Updated** during mobile review.');
	await coworker.getByRole('button', { name: 'Save description' }).click();
	await expect(coworker.getByText('Updated', { exact: true })).toBeVisible();
	await coworker.getByLabel('Write a comment').fill('Design review is ready.');
	await coworker.getByRole('button', { name: 'Post comment' }).click();
	await expect(coworker.getByText('Design review is ready.')).toBeVisible();
	if (process.env.MANAGR_VISUAL_DIR) {
		await coworker.evaluate(() => window.scrollTo(0, 0));
		await captureThemes(coworker, 'detail-mobile');
	}
	const mobileCreate = coworker.getByRole('button', { name: 'New issue', exact: true });
	await mobileCreate.click();
	const mobileComposer = coworker.getByRole('dialog', { name: 'New issue' });
	await expect(mobileComposer.getByLabel('Title')).toBeFocused();
	const composerBounds = await mobileComposer.boundingBox();
	expect(composerBounds!.width).toBeLessThan(390);
	await captureThemes(coworker, 'composer-mobile');
	await coworker.keyboard.press('Escape');
	await expect(mobileCreate).toBeFocused();
	await coworker.getByRole('button', { name: 'Workspace navigation' }).click();
	await coworker.getByRole('link', { name: 'My Issues' }).click();
	await expect(coworker.getByRole('link', { name: /Verify milestone progress/ })).toBeVisible();
	await coworker.getByRole('button', { name: 'Filter', exact: true }).click();
	const filterBounds = await coworker.locator('.popover-panel').boundingBox();
	expect(filterBounds!.x).toBeGreaterThanOrEqual(0);
	expect(filterBounds!.x + filterBounds!.width).toBeLessThanOrEqual(390);
	await captureThemes(coworker, 'filters-mobile');
	await coworker.keyboard.press('Escape');
	await page.goto(issueUrl);
	await page.locator('[data-interactive]').waitFor();
	await page.getByRole('button', { name: 'Reply', exact: true }).click();
	await page.getByLabel('Write a reply').fill('I will review this today.');
	await page.getByRole('button', { name: 'Post reply' }).click();
	await expect(page.getByText('I will review this today.')).toBeVisible();

	await page.goto('/issues');
	await page.locator('[data-interactive]').waitFor();
	if (process.env.MANAGR_VISUAL_DIR) {
		for (const [name, path] of [['list','/issues'], ['board','/issues?view=board'], ['project',projectUrl], ['detail',issueUrl], ['cycles','/cycles']]) {
			await page.goto(path);
			await page.locator('[data-interactive]').waitFor();
			await captureThemes(page, name);
		}
		await page.goto('/issues');
		await page.locator('[data-interactive]').waitFor();
	}
	const statusAction = (url: URL) => url.pathname === '/issues' && url.search === '?/status';
	await page.route(statusAction, (route) => route.abort());
	const targetRow = page.getByRole('link', { name: /Verify milestone progress/ }).locator('..');
	await targetRow.getByRole('combobox', { name: /Status for/ }).selectOption('todo');
	await expect(page.getByRole('alert')).not.toBeEmpty();
	await expect(targetRow.getByRole('combobox', { name: /Status for/ })).toHaveValue('in_progress');
	await page.unroute(statusAction);

	await page.goto(issueUrl);
	await page.locator('[data-interactive]').waitFor();
	await page.getByRole('button', { name: 'Archive', exact: true }).click();
	await page.getByRole('button', { name: 'Archive issue' }).click();
	await expect(page).toHaveURL(`${origin}/issues`);
	await expect(page.getByRole('link', { name: /Verify milestone progress/ })).toHaveCount(0);
	await page.goto(relatedUrl);
	await page.locator('[data-interactive]').waitFor();
	await page.getByRole('button', { name: 'Archive', exact: true }).click();
	await page.getByRole('button', { name: 'Archive issue' }).click();
	await expect(page.getByRole('heading', { name: 'No issues yet' })).toBeVisible();
	// An approved coworker can collaborate on open teams without team-admin permissions.
	const nonAdminCreate = await secondContext.request.post('/teams?/create', {
		headers: versionForm, form: { name: 'Denied', slug: 'denied' }
	});
	expect(nonAdminCreate.status()).toBe(403);
	const nonAdminSchedule = await secondContext.request.post('/cycles?/configure', { headers: versionForm, form: { cadence: '7' } });
	expect(nonAdminSchedule.status()).toBe(403);

	const reversedDates = await context.request.post('/projects?/create', {
		headers: versionForm, form: { title: 'Invalid schedule', startDate: '2026-12-22', targetDate: '2026-12-03', status: 'planned' }
	});
	expect(reversedDates.status()).toBe(400);
	await page.getByRole('link', { name: 'Teams', exact: true }).click();
	await page.getByRole('button', { name: 'New team' }).click();
	await page.getByLabel('Team name').fill('Design');
	await page.getByLabel('Team slug').fill('design');
	await page.getByRole('button', { name: 'Create team' }).click();
	const designTeam = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Design', exact: true }) });
	await expect(designTeam).toBeVisible();
	const designIssues = await designTeam.getByRole('link', { name: 'Issues', exact: true }).getAttribute('href');
	const designId = new URL(designIssues!, origin).searchParams.get('team')!;
	await designTeam.getByRole('button', { name: 'Join team' }).click();
	await expect(page.getByRole('region', { name: 'Your teams' }).getByRole('link', { name: 'Design' })).toBeVisible();
	await designTeam.getByRole('link', { name: 'Cycles' }).click();
	await page.getByRole('combobox', { name: 'Duration' }).selectOption('7');
	await page.getByRole('button', { name: 'Start cycles' }).click();
	await expect(page.getByRole('heading', { name: 'Cycle 1' })).toBeVisible();

	await page.goto(projectUrl);
	await page.locator('[data-interactive]').waitFor();
	await page.getByRole('button', { name: 'Edit project' }).click();
	const projectEditor = page.getByRole('dialog', { name: 'Edit project' });
	await projectEditor.getByLabel('Start date').fill('2026-12-03');
	await projectEditor.getByLabel('Target date').fill('2026-12-22');
	await projectEditor.getByLabel('Project status').selectOption('in_progress');
	await projectEditor.getByRole('checkbox', { name: 'Design', exact: true }).check();
	await projectEditor.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('navigation', { name: 'Project issues by team' })).toBeVisible();
	await page.getByRole('button', { name: 'Edit milestone Local pilot' }).click();
	await page.getByRole('dialog', { name: 'Edit milestone' }).getByLabel('Target date').fill('2026-12-15');
	await page.getByRole('dialog', { name: 'Edit milestone' }).getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Edit milestone' })).toBeHidden();

	const crossTeamProject = new URL(projectUrl).pathname.split('/').at(-1)!;
	const [{ id: targetMilestone }] = await sql`select id from milestones where project_id = ${crossTeamProject}`;
	const [{ id: designCycle }] = await sql`select id from cycles where team_id = ${designId} and closed_at is null`;
	const [{ id: mainCycle, team_id: mainTeam }] = await sql`select c.id, c.team_id from cycles c
		join teams t on t.id = c.team_id join workspaces w on w.id = t.workspace_id
		where w.slug = 'managr' and t.is_default and c.closed_at is null`;
	const unrelated = new URL(secondProjectUrl).pathname.split('/').at(-1)!;
	const fields = { title: 'Design contribution', status: 'todo', priority: 'none', teamId: designId, projectId: crossTeamProject, milestoneId: targetMilestone };
	const wrongCycle = await secondContext.request.post('/issues?/create', { headers: versionForm, form: { ...fields, cycleId: mainCycle } });
	expect(wrongCycle.status()).toBe(400);
	const wrongProject = await secondContext.request.post('/issues?/create', { headers: versionForm, form: { ...fields, projectId: unrelated, milestoneId: '' } });
	expect(wrongProject.status()).toBe(400);

	await coworker.goto(projectUrl + '?team=' + designId);
	await coworker.locator('[data-interactive]').waitFor();
	await coworker.getByRole('main').getByRole('button', { name: 'New issue', exact: true }).click();
	const contributor = coworker.getByRole('dialog', { name: 'New issue' });
	await expect(contributor.getByLabel('Team', { exact: true })).toHaveValue(designId);
	await expect(contributor.getByLabel('Project', { exact: true })).toHaveValue(crossTeamProject);
	await contributor.getByLabel('Title').fill(fields.title);
	await contributor.getByLabel('Milestone').selectOption(targetMilestone);
	await contributor.getByLabel('Cycle', { exact: true }).selectOption(designCycle);
	await contributor.getByRole('button', { name: 'Create issue' }).click();
	await coworker.getByRole('link', { name: 'Open issue', exact: true }).click();
	await expect(coworker.getByRole('heading', { name: fields.title })).toBeVisible();
	const contributorUrl = coworker.url();
	const contributorId = new URL(contributorUrl).pathname.split('/').at(-1)!;

	const mainIssue = await context.request.post('/issues?/create', {
		headers: versionForm, form: { ...fields, title: 'Engineering contribution', teamId: mainTeam, cycleId: mainCycle }
	});
	expect(mainIssue.status()).toBe(200);
	await page.goto(designIssues! + '&view=board');
	await expect(page.getByRole('link', { name: fields.title, exact: true })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Engineering contribution', exact: true })).toHaveCount(0);
	const savedTeamView = await context.request.post('/issues?/view', {
		headers: versionForm, form: { title: 'Design board', team: designId, view: 'board' }
	});
	expect(savedTeamView.status()).toBe(200);
	await page.goto('/views');
	await expect(page.getByRole('link', { name: 'Design board' })).toHaveAttribute('href', /^\/issues\?saved=/);

	await sql`update cycles set starts_at = now() - interval '8 days', ends_at = now() - interval '1 day' where id = ${designCycle}`;
	const results = await Promise.all([1, 2, 3].map(() =>
		context.request.post('/api/jobs/cycles', { headers: { authorization: `Bearer ${cycleSecret}`, 'content-type': 'application/json' } })
	));
	expect(results.map((result) => result.status())).toEqual([204, 204, 204]);
	expect(await sql`select number from cycles where team_id = ${designId} and closed_at is null`).toEqual([{ number: 2 }]);
	expect(await sql`select id from cycles where team_id = ${mainTeam} and closed_at is null`).toEqual([{ id: mainCycle }]);
	await coworker.reload();
	await coworker.locator('[data-interactive]').waitFor();
	await coworker.getByRole('button', { name: 'Move to team' }).click();
	const transfer = coworker.getByRole('dialog', { name: 'Move issue to team' });
	await transfer.getByRole('combobox', { name: 'Destination team' }).selectOption(mainTeam);
	await expect(transfer.getByText(/cycle assignment will be cleared/)).toBeVisible();
	await transfer.getByRole('button', { name: 'Move issue', exact: true }).click();
	await expect(transfer).toBeHidden();
	await expect(coworker).toHaveURL(contributorUrl);
	expect(await sql`select team_id, cycle_id, project_id, milestone_id from issues where id = ${contributorId}`).toEqual([
		{ team_id: mainTeam, cycle_id: null, project_id: crossTeamProject, milestone_id: targetMilestone }
	]);

	const exclusiveMilestone = await context.request.post(secondProjectUrl + '?/milestone', {
		headers: versionForm, form: { title: 'Portal launch' }
	});
	expect(exclusiveMilestone.status()).toBe(200);
	const [{ id: portalMilestone }] = await sql`select id from milestones where project_id = ${unrelated}`;
	const exclusiveIssue = await context.request.post('/issues?/create', {
		headers: versionForm,
		form: { ...fields, title: 'Portal follow-up', projectId: unrelated, milestoneId: portalMilestone, teamId: mainTeam, cycleId: mainCycle }
	});
	expect(exclusiveIssue.status()).toBe(200);
	const [{ id: portalIssue }] = await sql`select id from issues where title = 'Portal follow-up'`;
	await coworker.goto('/issues/' + portalIssue);
	await coworker.locator('[data-interactive]').waitFor();
	await coworker.getByRole('button', { name: 'Move to team' }).click();
	await transfer.getByLabel('Destination team').selectOption(designId);
	await expect(transfer.getByText(/project and milestone assignments will be cleared/)).toBeVisible();
	expect(await sql`select project_id, milestone_id from issues where id = ${portalIssue}`).toEqual([
		{ project_id: unrelated, milestone_id: portalMilestone }
	]);
	await transfer.getByRole('button', { name: 'Move issue', exact: true }).click();
	await expect(transfer).toBeHidden();
	expect(await sql`select team_id, cycle_id, project_id, milestone_id from issues where id = ${portalIssue}`).toEqual([
		{ team_id: designId, cycle_id: null, project_id: null, milestone_id: null }
	]);

	await page.goto('/roadmap');
	await page.locator('[data-interactive]').waitFor();
	await page.getByRole('button', { name: 'New initiative' }).click();
	const initiativeEditor = page.getByRole('dialog', { name: 'New initiative' });
	await initiativeEditor.getByLabel('Title').fill('Launch readiness');
	await initiativeEditor.getByLabel('Owner').selectOption({ label: 'Designer' });
	await initiativeEditor.getByLabel('Initiative status').selectOption('active');
	await initiativeEditor.getByRole('button', { name: 'Create initiative' }).click();
	await expect(page.getByRole('heading', { name: 'Launch readiness' })).toBeVisible();
	const initiativeUrl = page.url();
	await page.getByRole('combobox', { name: 'Project to link' }).selectOption(crossTeamProject);
	await page.getByRole('button', { name: 'Link project' }).click();
	await expect(page.getByRole('button', { name: 'Unlink Managr Pilot' })).toBeVisible();
	await page.getByRole('combobox', { name: 'Project to link' }).selectOption(unrelated);
	await page.getByRole('button', { name: 'Link project' }).click();
	await expect(page.getByRole('button', { name: 'Unlink Customer Portal' })).toBeVisible();
	await page.goto(initiativeUrl + '?view=timeline&scale=month&month=2026-12');
	await page.locator('[data-interactive]').waitFor();
	await expect(page.getByRole('region', { name: 'Unscheduled' }).getByRole('link', { name: 'Customer Portal' })).toBeVisible();
	await page.getByRole('link', { name: 'Quarter', exact: true }).click();
	await expect(page.getByRole('navigation', { name: 'Timeline period' })).toContainText('October 2026');
	await captureThemes(page, 'initiative-timeline');
	await coworker.goto(page.url());
	await expect(coworker.getByRole('region', { name: 'Scheduled projects' })).toBeVisible();
	expect(await coworker.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	await captureThemes(coworker, 'initiative-timeline-mobile');
	await page.getByRole('link', { name: /Local pilot, / }).click();
	await expect(page).toHaveURL(new RegExp('milestone-' + targetMilestone + '$'));
	await expect(page.getByRole('link', { name: /Design contribution/ })).toBeVisible();
	await page.goto('/projects?view=timeline&month=2026-12');
	await expect(page.getByRole('region', { name: 'Project timeline' })).toBeVisible();


	console.log('Verifying shared views, bulk edits, sync, and intake.');
	await page.goto('/teams/' + designId);
	await expect(page.getByRole('link', { name: 'Current cycle board' })).toHaveAttribute('href', /[?&]cycle=/);
	await page.getByRole('link', { name: 'Current cycle board' }).click();
	await expect(page).toHaveURL(/view=board/);
	expect((await context.request.get('/issues?team=' + designId + '&cycle=' + mainCycle)).status()).toBe(404);

	console.log('Checking whether two members can open the same saved board.');
	const published = await context.request.post('/issues?/view', {
		headers: versionForm, form: { title: 'Published Design board', team: designId, view: 'board', visibility: 'team' }
	});
	expect(published.status()).toBe(200);
	await page.goto('/views');
	const sharedHref = await page.getByRole('link', { name: 'Published Design board' }).getAttribute('href');
	expect(sharedHref).toMatch(/^\/issues\?saved=/);
	await coworker.goto(sharedHref!);
	await expect(coworker.getByRole('heading', { name: 'Published Design board' })).toBeVisible();
	await expect(coworker.getByRole('link', { name: 'Portal follow-up', exact: true })).toBeVisible();
	await expect(coworker.getByRole('link', { name: 'Design contribution', exact: true })).toHaveCount(0);
	const [{ id: privateView }] = await sql`select id from issue_views where title = 'Design board'`;
	expect((await secondContext.request.get('/issues?saved=' + privateView)).status()).toBe(404);
	expect((await secondContext.request.post('/issues?/view', {
		headers: versionForm, form: { title: 'Invalid published view', scope: 'mine', visibility: 'workspace' }
	})).status()).toBe(400);

	console.log('Checking partial bulk success against a stale issue version.');
	await page.goto('/issues?view=board');
	await page.locator('[data-interactive]').waitFor();
	const bulkTarget = page.getByRole('link', { name: 'Engineering contribution', exact: true });
	const staleTarget = page.getByRole('link', { name: 'Portal follow-up', exact: true });
	await bulkTarget.focus();
	await page.keyboard.press('x');
	await staleTarget.focus();
	await page.keyboard.press('x');
	await sql`update issues set version = version + 1 where id = ${portalIssue}`;
	await page.getByLabel('Bulk change').selectOption('priority');
	await page.getByLabel('Bulk value').selectOption('urgent');
	await page.getByRole('button', { name: 'Apply to selected', exact: true }).click();
	await expect(page.getByText('This issue changed.', { exact: false })).toBeVisible();
	expect(await sql`select priority from issues where title = 'Engineering contribution'`).toEqual([{ priority: 'urgent' }]);
	expect(await sql`select priority from issues where id = ${portalIssue}`).toEqual([{ priority: 'none' }]);

	console.log('Checking idempotent queued edits and cursor updates.');
	const snapshot = await (await context.request.get('/api/sync/snapshot')).json();
	const portalSnapshot = snapshot.issues.find(({ id }: { id: string }) => id === portalIssue);
	const mutation = { mutationId: randomUUID(), issueId: portalIssue, baseVersion: portalSnapshot.version, patch: { priority: 'low' } };
	const replay = (edit: typeof mutation) => context.request.post('/api/sync/mutations', {
		headers: { origin }, data: { protocol: 1, workspaceId: snapshot.workspaceId, memberId: snapshot.memberId, mutation: edit }
	});
	expect(await (await replay(mutation)).json()).toMatchObject({ outcome: 'applied', replayed: false });
	expect(await (await replay(mutation)).json()).toMatchObject({ outcome: 'applied', replayed: true });
	expect((await replay({ ...mutation, patch: { priority: 'urgent' } })).status()).toBe(422);
	expect((await replay({ ...mutation, mutationId: randomUUID() })).status()).toBe(409);
	const changes = await (await secondContext.request.get('/api/sync/changes?after=' + snapshot.cursor)).json();
	expect(changes.issues).toContainEqual(expect.objectContaining({ id: portalIssue, priority: 'low' }));
	expect((await fetch(origin + '/api/sync/snapshot')).status).toBe(401);

	console.log('Checking the request, issue, and Inbox workflow.');
	await coworker.goto('/requests?team=' + designId);
	await coworker.locator('[data-interactive]').waitFor();
	await coworker.getByRole('button', { name: 'New request' }).click();
	await coworker.getByLabel('Summary').fill('Unify pilot notifications');
	await coworker.getByLabel('Context').fill('Quiet hours should respect team schedules.');
	await coworker.getByRole('button', { name: 'Submit request' }).click();
	await expect(coworker.getByRole('heading', { name: 'Unify pilot notifications' })).toBeVisible();
	const requestUrl = coworker.url();
	expect(await sql`select id from issues where title = 'Unify pilot notifications'`).toHaveLength(0);
	await page.goto(requestUrl);
	await page.locator('[data-interactive]').waitFor();
	await page.locator('select[name=operation]').selectOption('request_info');
	await page.getByLabel('Decision note').fill('Which schedule should take precedence?');
	await page.getByRole('button', { name: 'Save decision' }).click();
	await expect(page.getByText('Which schedule should take precedence?')).toBeVisible();
	await coworker.reload();
	await coworker.locator('[data-interactive]').waitFor();
	await coworker.locator('select[name=operation]').selectOption('add_info');
	await coworker.getByLabel('Additional information').fill('Prefer the receiving team schedule.');
	await coworker.getByRole('button', { name: 'Save decision' }).click();
	await expect(coworker.getByText('Prefer the receiving team schedule.')).toBeVisible();
	const acceptances = await Promise.all([1, 2].map(() => context.request.post(requestUrl + '?/review', {
		headers: versionForm, form: { operation: 'accept', assigneeId: designer.id }
	})));
	expect(acceptances.map((response) => response.status())).toEqual([200, 200]);
	const accepted = await sql`select id, number, status, team_id from issues where title = 'Unify pilot notifications'`;
	expect(accepted).toEqual([expect.objectContaining({ status: 'backlog', team_id: designId })]);
	await coworker.goto('/inbox');
	await expect(coworker.getByRole('button', { name: /Unify pilot notifications Assigned to you Unread/ })).toBeVisible();
	await page.goto('/inbox');
	await expect(page.getByRole('button', { name: /Unify pilot notifications/ })).toHaveCount(0);
	await page.goto('/search?q=quiet+hours&team=' + designId);
	await expect(page.getByRole('link', { name: /Unify pilot notifications/ })).toBeVisible();
	await page.goto('/search?q=MNG-' + accepted[0].number);
	await expect(page.getByRole('link', { name: /Unify pilot notifications/ })).toHaveAttribute('href', '/issues/' + accepted[0].id);


	console.log('Verifying project documents and publishing snapshots.');
	await page.goto('/updates/project/' + crossTeamProject);
	await page.locator('[data-interactive]').waitFor();
	await page.getByRole('button', { name: 'New document' }).click();
	await page.getByLabel('Document title').fill('Pilot decisions');
	await page.getByLabel('Document (Markdown)').fill('Use one shared notification schedule.');
	await page.getByRole('button', { name: 'Save document' }).click();
	await expect(page.getByText('Pilot decisions')).toBeVisible();
	await page.getByRole('button', { name: 'Publish update' }).click();
	await page.getByLabel('Summary (Markdown)').fill('Team rollout is on track.');
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(page.getByText('Team rollout is on track.')).toBeVisible();
	const [{ id: updateId, snapshot: storedProgress }] = await sql`select id, snapshot from progress_updates where project_id = ${crossTeamProject}`;
	await sql`update issues set estimate = 10, status = 'done', version = version + 1 where id = ${contributorId}`;
	expect((await context.request.post('/updates/project/' + crossTeamProject + '?/publish', {
		headers: versionForm, form: { id: updateId, health: 'at_risk', summary: 'Corrected progress note.' }
	})).status()).toBe(200);
	expect(await sql`select snapshot from progress_updates where id = ${updateId}`).toEqual([{ snapshot: storedProgress }]);
	await coworker.goto('/updates');
	await expect(coworker.getByText('Corrected progress note.')).toBeVisible();
	expect(await sql`select completed, rolled_over from cycle_reports where cycle_id = ${designCycle}`).toEqual([{ completed: 0, rolled_over: 1 }]);

	const githubPayload = (title: string, state: string, updated: string) => JSON.stringify({
		installation: { id: 10 }, repository: { id: 20, full_name: 'fixture/pilot' },
		pull_request: { number: 2, title, body: null, html_url: 'https://github.com/fixture/pilot/pull/2', state, updated_at: updated }
	});
	const sendGithub = (payload: string, deliveryId = randomUUID(), token = ghSecret) => context.request.post('/api/webhooks/github', {
		headers: { 'content-type': 'application/json', 'x-github-delivery': deliveryId, 'x-github-event': 'pull_request',
			'x-hub-signature-256': 'sha256=' + createHmac('sha256', token).update(payload).digest('hex') },
		data: payload
	});
	const issueKey = 'MNG-' + accepted[0].number;
	const merged = githubPayload(issueKey + ' Improve alerts', 'closed', '2026-12-03T12:00:00Z');
	const deliveryId = randomUUID();
	expect((await sendGithub(merged, deliveryId, 'incorrect')).status()).toBe(401);
	expect((await sendGithub(merged, deliveryId)).status()).toBe(202);
	expect((await sendGithub(merged, deliveryId)).status()).toBe(202);
	expect((await sendGithub(githubPayload(issueKey, 'open', '2026-12-03T11:00:00Z'))).status()).toBe(202);
	const processDeliveries = () => context.request.post('/api/jobs/providers', {
		headers: { 'content-type': 'application/json', authorization: 'Bearer ' + providerSecret }
	});
	expect((await processDeliveries()).status()).toBe(204);
	expect(await sql`select state from github_links where issue_id = ${accepted[0].id}`).toEqual([{ state: 'closed' }]);
	expect(await sql`select count(*)::int as count from provider_deliveries where provider = 'github'`).toEqual([{ count: 2 }]);
	await coworker.goto('/issues/' + accepted[0].id);
	await expect(coworker.getByRole('link', { name: 'fixture/pilot #2' })).toBeVisible();
	expect((await secondContext.request.get('/integrations')).status()).toBe(403);

	if (productionSmoke) {
		console.log('Verifying Slack message capture, cross-instance WebSocket wakeups, and offline reload.');
		const seconds = String(Math.floor(Date.now() / 1000));
		const form = new URLSearchParams({ payload: JSON.stringify({
			type: 'message_action', callback_id: 'managr_request', team: { id: 'TEAM123' }, channel: { id: 'CHAN123' },
			message: { ts: seconds + '.123456', text: 'Slack capture fixture' }
		}) }).toString();
		const slackHeaders = { 'content-type': 'application/x-www-form-urlencoded', 'x-slack-request-timestamp': seconds,
			'x-slack-signature': 'v0=' + createHmac('sha256', slackSecret).update('v0:' + seconds + ':' + form).digest('hex') };
		for (let attempt = 0; attempt < 2; attempt++) {
			expect((await context.request.post('/api/webhooks/slack', { headers: slackHeaders, data: form })).status()).toBe(200);
		}
		expect((await processDeliveries()).status()).toBe(204);
		expect(await sql`select team_id, source_url from requests where title = 'Slack capture fixture'`).toEqual([
			{ team_id: defaultTeamId, source_url: 'https://managr-fixture.slack.com/archives/CHAN123/p' + seconds + '123456' }
		]);

		const peerPort = String(Number(port) + 1);
		const peerOrigin = 'http://127.0.0.1:' + peerPort;
		peer = Bun.spawn(['node', 'server.js'], {
			env: { ...appEnvironment, PORT: peerPort, ORIGIN: peerOrigin }, stdout: 'inherit', stderr: 'inherit'
		});
		await expect.poll(async () => {
			if (peer?.exitCode !== null) throw new Error('The second Managr instance stopped.');
			try {
				const response = await context.request.get(peerOrigin + '/healthz', { timeout: 3_000 });
				return response.status();
			} catch (error) {
				return error instanceof Error ? error.message.split('\n')[0] : 'Connection failed';
			}
		}, { timeout: 45_000 }).toBe(200);
		const cursor = await (await context.request.get('/api/sync/identity')).json();
		const cookie = (await context.cookies()).map(({ name, value }) => name + '=' + value).join('; ');
		const stream = new WebSocket(peerOrigin.replace('http:', 'ws:') + '/api/sync/stream', { origin: peerOrigin, headers: { cookie } });
		const heads: string[] = [];
		stream.on('error', (error) => errors.push(error.message));
		stream.on('message', (message) => heads.push(JSON.parse(String(message)).head));
		try {
			await expect.poll(() => heads[0]).toBe(cursor.head);
			const [{ version }] = await sql`select version from issues where id = ${portalIssue}`;
			expect((await context.request.post('/issues/' + portalIssue + '?/property', {
				headers: versionForm, form: { version: String(version), property: 'estimate', value: '3' }
			})).status()).toBe(200);
			await expect.poll(() => heads.length, { timeout: 10_000 }).toBeGreaterThan(1);
		} finally {
			stream.terminate();
		}

		await page.goto('/offline');
		await page.getByRole('button', { name: 'Enable offline access' }).click();
		await expect(page.getByText(/0 pending/)).toBeVisible();
		await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 30_000 });
		await page.goto('/issues/' + portalIssue);
		await page.locator('[data-interactive]').waitFor();
		await page.goto('/offline');
		await context.setOffline(true);
		await page.goto('/issues');
		await expect(page).toHaveURL(origin + '/offline');
		await page.getByRole('button', { name: /Portal follow-up/ }).click();
		await page.getByLabel('Title', { exact: true }).fill('Portal follow-up offline');
		await page.getByRole('button', { name: 'Queue edit' }).click();
		await expect(page.getByText('Edit queued.')).toBeVisible();
		await page.getByRole('button', { name: 'Queue another edit' }).click();
		await page.getByLabel('Estimate', { exact: true }).fill('8');
		await page.getByRole('button', { name: 'Queue edit', exact: true }).click();
		await expect(page.getByText(/2 pending/)).toBeVisible();
		await page.reload();
		await expect(page.getByText(/2 pending/)).toBeVisible();
		await sql`update issues set version = version + 1 where id = ${portalIssue}`;
		const reconnectStarted = performance.now();
		await context.setOffline(false);
		await expect(page.getByRole('button', { name: /Portal follow-up · Review edit/ })).toBeVisible({ timeout: 25_000 });
		await page.getByRole('button', { name: /Portal follow-up · Review edit/ }).click();
		await page.getByRole('button', { name: 'Reapply changes' }).click();
		await expect(page.getByText(/0 pending/)).toBeVisible({ timeout: 25_000 });
		expect(await sql`select title, estimate from issues where id = ${portalIssue}`).toEqual([{ title: 'Portal follow-up offline', estimate: 8 }]);
		console.log('Offline conflict and manual reapply took ' + Math.round(performance.now() - reconnectStarted) + ' ms after reconnect.');
		await page.goto('/issues/' + portalIssue);
	}


	if (process.env.MANAGR_SMOKE_MEASURE === '1') {
		await sql`insert into issues (workspace_id, team_id, title, description)
			select ${snapshot.workspaceId}, case when n % 2 = 0 then ${mainTeam}::uuid else ${designId}::uuid end,
				'Benchmark issue ' || n, case when n % 1000 = 0 then 'quinquennial' else 'Benchmark description' end
			from generate_series(1, 5000) n`;
		await sql`analyze issues`;
		for (const [label, path] of [
			['Search', '/search?q=quinquennial'], ['Team board', '/issues?team=' + designId + '&view=board'], ['Snapshot', '/api/sync/snapshot']
		]) {
			await context.request.get(path);
			const samples: number[] = [];
			let bytes = 0;
			for (let trial = 0; trial < 5; trial++) {
				const start = performance.now();
				const response = await context.request.get(path);
				const body = await response.body();
				expect(response.ok()).toBe(true);
				samples.push(performance.now() - start);
				bytes = body.byteLength;
			}
			samples.sort((a, b) => a - b);
			console.log(label + ' with 5,000 added issues · median ' + Math.round(samples[2]) + ' ms · ' + bytes + ' bytes');
		}
		const plan = await sql`explain (analyze, format json)
			select id from issues where archived_at is null
			and to_tsvector('simple', title || ' ' || description) @@ websearch_to_tsquery('simple', 'quinquennial')`;
		console.log('Rare-term query uses the issue GIN index · ' + JSON.stringify(plan).includes('issues_search_text'));
	}

	await page.locator('.account-menu summary').click();
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(`${origin}/login`);
	await page.goto('/issues');
	await expect(page).toHaveURL(`${origin}/login`);
	expect(errors).toEqual([]);
	console.log('Pilot browser smoke test passed.');
} finally {
	await browser?.close();
	await Promise.all([stopServer(peer), stopServer(server)]);
	await sql.end();
	await admin`drop database ${admin(databaseName)} with (force)`;
	await admin.end();
}
