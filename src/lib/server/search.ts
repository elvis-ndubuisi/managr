import { and, desc, eq, exists, isNull, or, sql } from 'drizzle-orm';
import { db } from './db';
import { issues, projects, projectTeams } from './db/schema';

export const searchPageSize = 25;

export async function searchWorkspace(workspaceId: string, query: string, teamId: string | null, page: number) {
	const search = sql`websearch_to_tsquery('simple', ${query})`;
	const issueText = sql`to_tsvector('simple', ${issues.title} || ' ' || ${issues.description})`;
	const projectText = sql`to_tsvector('simple', ${projects.title})`;
	const key = /^MNG-([1-9]\d{0,9})$/i.exec(query);
	const issueNumber = Number(key?.[1]);
	const exact = key && issueNumber <= 2147483647 ? eq(issues.number, issueNumber) : undefined;
	const issueRank = sql<number>`ts_rank(${issueText}, ${search}) + ${exact ? sql`case when ${exact} then 2 else 0 end` : sql`0`}`;
	const projectRank = sql<number>`ts_rank(${projectText}, ${search})`;
	const participation = teamId ? exists(db.select({ id: projectTeams.teamId }).from(projectTeams).where(and(
		eq(projectTeams.workspaceId, workspaceId), eq(projectTeams.projectId, projects.id), eq(projectTeams.teamId, teamId)))) : undefined;
	const offset = (page - 1) * searchPageSize;
	const [issueMatches, projectMatches] = await Promise.all([
		db.select({ id: issues.id, number: issues.number, title: issues.title, rank: issueRank, teamId: issues.teamId })
			.from(issues).where(and(eq(issues.workspaceId, workspaceId), isNull(issues.archivedAt), teamId ? eq(issues.teamId, teamId) : undefined,
				or(exact, sql`${issueText} @@ ${search}`))).orderBy(desc(issueRank), desc(issues.number)).limit(searchPageSize + 1).offset(offset),
		db.select({ id: projects.id, title: projects.title, rank: projectRank }).from(projects).where(and(
			eq(projects.workspaceId, workspaceId), participation, sql`${projectText} @@ ${search}`
		)).orderBy(desc(projectRank), projects.title, projects.id).limit(searchPageSize + 1).offset(offset)
	]);
	return { issues: issueMatches.slice(0, searchPageSize), projects: projectMatches.slice(0, searchPageSize),
		hasNext: issueMatches.length > searchPageSize || projectMatches.length > searchPageSize };
}
