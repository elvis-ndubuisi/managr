/// <reference lib="webworker" />
import { dev, version } from '$app/env';
import { immutable } from '$app/manifest';

const worker = self as unknown as ServiceWorkerGlobalScope;
const appEntry = immutable.find(({ path }) => path.includes('/entry/app.'));
const cacheName = 'managr-shell-' + (version ?? appEntry?.path ?? 'dev');
const entry = new URL('offline', worker.registration.scope).pathname;
const assets = new Set(immutable.map(({ path }) => new URL(path, worker.registration.scope).pathname));

worker.addEventListener('install', (event) => {
	event.waitUntil((async () => {
		const cache = await caches.open(cacheName);
		await cache.addAll([...assets, entry]);
		await worker.skipWaiting();
	})());
});

worker.addEventListener('activate', (event) => {
	event.waitUntil((async () => {
		for (const key of await caches.keys()) {
			if (key.startsWith('managr-shell-') && key !== cacheName) await caches.delete(key);
		}
		await worker.clients.claim();
	})());
});

worker.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);
	if (dev || event.request.method !== 'GET' || url.origin !== worker.location.origin) return;
	if (assets.has(url.pathname)) {
		event.respondWith(caches.open(cacheName).then(async (cache) => (await cache.match(url.pathname)) ?? fetch(event.request)));
	} else if (event.request.mode === 'navigate' && (url.pathname === entry || url.pathname === '/issues' || /^\/issues\/[\da-f-]{36}$/.test(url.pathname))) {
		event.respondWith(fetch(event.request).catch(async () => {
			if (url.pathname !== entry) {
				const fallback = new URL(entry, url);
				for (const field of ['scope', 'cycle', 'team', 'view']) {
					const value = url.searchParams.get(field);
					if (value) fallback.searchParams.set(field, value);
				}
				const issueId = url.pathname.split('/')[2];
				if (issueId) fallback.searchParams.set('issue', issueId);
				return Response.redirect(fallback, 302);
			}
			return (await caches.open(cacheName)).match(entry).then((response) => response ?? Response.error());
		}));
	}
});
