import { randomUUID } from 'node:crypto';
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
const origin = `http://127.0.0.1:${port}`;
const secret = randomUUID() + randomUUID();
const cycleSecret = randomUUID() + randomUUID();
const designerEmail = 'designer@example.com';
const founderEmail = 'founder@example.com';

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

	server = Bun.spawn(['bun', 'run', 'dev', '--host', '127.0.0.1', '--port', port, '--strictPort', '--bypass-lock'], {
		env: { ...process.env, DATABASE_URL: dbUrl.toString(), ORIGIN: origin, BETTER_AUTH_SECRET: secret,
			APPROVED_EMAILS: `${founderEmail},${designerEmail}`, GOOGLE_CLIENT_ID: 'pilot-test-client', GOOGLE_CLIENT_SECRET: 'fixture-unused',
			WORKSPACE_ADMIN_EMAILS: founderEmail, CYCLE_JOB_SECRET: cycleSecret },
		stdout: 'inherit', stderr: 'inherit'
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
	await page.goto('/design-system');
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
	const unauthorizedJob = await context.request.post('/api/jobs/cycles');
	expect(unauthorizedJob.status()).toBe(401);
	const scheduler = await context.request.post('/api/jobs/cycles', { headers: { authorization: `Bearer ${cycleSecret}` } });
	expect(scheduler.status()).toBe(204);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Cycle 3' })).toHaveCount(0);
	await sql`update cycles set starts_at = now() - interval '8 days', ends_at = now() - interval '1 day' where number = 2`;
	for (let attempt = 0; attempt < 2; attempt += 1) {
		const dueJob = await context.request.post('/api/jobs/cycles', { headers: { authorization: `Bearer ${cycleSecret}` } });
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
	await expect(page.getByRole('link', { name: 'Design board' })).toHaveAttribute('href', designIssues + '&view=board');

	await sql`update cycles set starts_at = now() - interval '8 days', ends_at = now() - interval '1 day' where id = ${designCycle}`;
	const results = await Promise.all([1, 2, 3].map(() =>
		context.request.post('/api/jobs/cycles', { headers: { authorization: `Bearer ${cycleSecret}` } })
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

	await page.locator('.account-menu summary').click();
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(`${origin}/login`);
	await page.goto('/issues');
	await expect(page).toHaveURL(`${origin}/login`);
	expect(errors).toEqual([]);
	console.log('Pilot browser smoke test passed.');
} finally {
	await browser?.close();
	server?.kill();
	await server?.exited;
	await sql.end();
	await admin`drop database ${admin(databaseName)} with (force)`;
	await admin.end();
}
