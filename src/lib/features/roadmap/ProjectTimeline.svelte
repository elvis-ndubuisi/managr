<script lang="ts">
	import ChevronLeft from '#lib/components/icons/ChevronLeft.svelte';
	import ChevronRight from '#lib/components/icons/ChevronRight.svelte';
	import Progress from '#lib/features/projects/Progress.svelte';
	import { targetDateLabel } from '#lib/features/projects/progress.ts';
	import { projectStatusLabels, type ProjectStatus } from '#lib/features/projects/planning.ts';
	import { timelineHref, timelinePlacement, timelineRange, type TimelinePeriod } from './timeline';

	type Project = { id: string; title: string; startDate: string | null; targetDate: string | null; status: ProjectStatus; total: number; completed: number };
	type Milestone = { id: string; projectId: string; title: string; targetDate: string | null };
	let { projects, milestones, period, path }: { projects: Project[]; milestones: Milestone[]; period: TimelinePeriod; path: string } = $props();
	let range = $derived(timelineRange(period));
	let rows = $derived(projects.map((project) => ({
		project,
		placement: timelinePlacement(project.startDate, project.targetDate, range),
		markers: milestones.filter(({ projectId, targetDate }) => projectId === project.id && targetDate)
			.flatMap((milestone) => {
				const placement = timelinePlacement(null, milestone.targetDate, range);
				return placement?.kind === 'marker' ? [{ ...milestone, position: placement.start }] : [];
			})
	})));
	let visible = $derived(rows.filter(({ placement, markers }) => (placement && placement.kind !== 'unscheduled') || markers.length));
	let unscheduled = $derived(rows.filter(({ placement }) => placement?.kind === 'unscheduled'));
	let outside = $derived(rows.filter((row) => !visible.includes(row) && !unscheduled.includes(row)));
	const formatter = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
	const monthLabel = (month: string) => formatter.format(new Date(month + '-01T00:00:00Z'));
	const shortMonth = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
	const week = 7 * 86_400_000;
	let ticks = $derived(period.scale === 'quarter'
		? range.columns.map((month) => {
			const date = new Date(month + '-01T00:00:00Z');
			return { time: date.getTime(), label: shortMonth.format(date) };
		})
		: Array.from({ length: Math.ceil((range.end - range.start) / week) }, (_, index) => ({
			time: range.start + index * week, label: String(index * 7 + 1)
		})));
	const position = (time: number) => (time - range.start) * 100 / (range.end - range.start);
</script>

<section class="project-timeline" aria-label="Project timeline">
	<div class="timeline-toolbar">
		<nav class="view-actions" aria-label="Timeline time scale">
			<a class="button secondary" href={timelineHref(path, { ...period, scale: 'month' })} aria-current={period.scale === 'month' ? 'page' : undefined}>Month</a>
			<a class="button secondary" href={timelineHref(path, { ...period, scale: 'quarter' })} aria-current={period.scale === 'quarter' ? 'page' : undefined}>Quarter</a>
		</nav>
		<nav class="view-actions" aria-label="Timeline period">
			<a class="icon-button" href={timelineHref(path, { ...period, month: range.previous })} aria-label="Previous period"><ChevronLeft size={17} aria-hidden="true" /></a>
			<span>{monthLabel(period.month)}{#if period.scale === 'quarter'} – {monthLabel(range.columns[2])}{/if}</span>
			<a class="icon-button" href={timelineHref(path, { ...period, month: range.next })} aria-label="Next period"><ChevronRight size={17} aria-hidden="true" /></a>
		</nav>
	</div>
	{#if visible.length}
		<div class="timeline-scroll" role="region" aria-label="Scheduled projects">
			<div class="timeline-grid">
				<div class="timeline-row timeline-months"><span>Project</span>
					<div class="timeline-dates">
						{#each ticks as tick (tick.time)}
							<span style:left={`${position(tick.time)}%`}>{tick.label}</span>
						{/each}
					</div>
				</div>
				{#each visible as { project, placement, markers } (project.id)}
					<div class="timeline-row">
						<div class="timeline-project">
							<a href={`/projects/${project.id}`}>{project.title}</a>
							<span class="muted">{projectStatusLabels[project.status]}</span>
							<Progress {...project} />
						</div>
						<div class="timeline-lane" style:min-height={`${Math.max(64, 44 + markers.length * 18)}px`}>
							{#each ticks.slice(1) as tick (tick.time)}<span class="timeline-tick" style:left={`${position(tick.time)}%`} aria-hidden="true"></span>{/each}
							{#if placement?.kind === 'bar' || placement?.kind === 'marker'}
								<a class="timeline-schedule" class:timeline-marker={placement.kind === 'marker'}
									style:left={`${placement.start}%`} style:width={placement.kind === 'bar' ? `${placement.width}%` : undefined}
									href={`/projects/${project.id}`}
									aria-label={`${project.title}, ${[project.startDate, project.targetDate].filter(Boolean).join(' to ')}`}
									title={[project.startDate, project.targetDate].filter(Boolean).join(' – ')}></a>
							{/if}
							{#each markers as marker, index (marker.id)}
								<a class="timeline-milestone" style:left={`${marker.position}%`} style:top={`${34 + index * 18}px`}
									href={`/projects/${project.id}#milestone-${marker.id}`}
									aria-label={`${marker.title}, ${targetDateLabel(marker.targetDate!)}`}
									title={`${marker.title} · ${targetDateLabel(marker.targetDate!)}`}>◆</a>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		</div>
	{:else}
		<p class="muted timeline-empty">No project dates in this period.</p>
	{/if}
	{#snippet projectLinks(label: string, entries: typeof rows)}
		{#if entries.length}
			<section class="timeline-other" aria-label={label}>
				<h3>{label}</h3>
				<ul>
					{#each entries as { project } (project.id)}
						<li>
							<a href={`/projects/${project.id}`}>{project.title}</a>
							<span class="tag">{projectStatusLabels[project.status]}</span>
							<span class="muted">{project.completed} of {project.total} complete</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/snippet}
	{@render projectLinks('Unscheduled', unscheduled)}
	{@render projectLinks('Outside this period', outside)}
</section>
