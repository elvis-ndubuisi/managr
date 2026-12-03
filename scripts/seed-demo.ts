import postgres from 'postgres';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(databaseUrl).hostname)) {
	throw new Error('Demo data requires a local Postgres DATABASE_URL.');
}

const sql = postgres(databaseUrl, { max: 1 });

try {
	await sql.begin(async (transaction) => {
		const [workspace] = await transaction<{ id: string }[]>`select id from workspaces where slug = 'managr'`;
		if (!workspace) throw new Error('Run the migrations before seeding the demo.');
		const [team] = await transaction<{ id: string }[]>`select id from teams where workspace_id = ${workspace.id} and is_default`;
		if (!team) throw new Error('Run the team migration before seeding the demo.');
		const projects = [
			{ id: '1cab8290-ce34-485b-badd-f6f425b4bea9', title: 'Managr Pilot', description: 'Validate the issue-to-milestone workflow.' },
			{ id: 'de15776f-f384-4628-895b-fa94f246294e', title: 'Customer Portal', description: 'A second project for testing workspace organization.' }
		];
		for (const project of projects) {
			const [created] = await transaction`insert into projects (id, workspace_id, lead_team_id, title, description)
				values (${project.id}, ${workspace.id}, ${team.id}, ${project.title}, ${project.description}) on conflict (id) do nothing returning id`;
			if (created) await transaction`insert into project_teams (workspace_id, project_id, team_id)
				values (${workspace.id}, ${project.id}, ${team.id}) on conflict do nothing`;
		}
		const [{ lead_team_id: leadTeamId }] = await transaction<{ lead_team_id: string }[]>`select lead_team_id from projects where id = ${projects[0].id} and workspace_id = ${workspace.id}`;
		const milestoneId = '312df288-68d9-4261-8c9e-70b50b92e7bf';
		await transaction`insert into milestones (id, workspace_id, project_id, title)
			values (${milestoneId}, ${workspace.id}, ${projects[0].id}, 'Local pilot') on conflict (id) do nothing`;
		await transaction`insert into issues (id, workspace_id, team_id, project_id, milestone_id, title, description, status)
			values ('15ce7682-1d63-4d53-89fd-d04e1cc2b333', ${workspace.id}, ${leadTeamId}, ${projects[0].id}, ${milestoneId},
				'Verify issue and milestone progress', '**Acceptance criteria**\n- Move this issue to Done.\n- Check the milestone and project progress.', 'backlog')
			on conflict (id) do nothing`;
	});
	console.log('Managr Pilot and Customer Portal demo projects are ready.');
} finally {
	await sql.end();
}
