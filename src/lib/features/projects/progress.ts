export function progressPercent(completed: number, total: number) {
	return total ? Math.round((completed / total) * 100) : 0;
}

export function targetDateLabel(date: string) {
	return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}
