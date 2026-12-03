import { createServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { handler } from './build/handler.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';
const origin = new URL(process.env.ORIGIN ?? 'http://localhost:' + port).origin;
const internal = 'http://' + (host.includes(':') ? '[::1]' : host === '0.0.0.0' ? '127.0.0.1' : host) + ':' + port;
const stream = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 512, autoPong: false });
const sessions = new Map();
const maxSockets = 200;

async function identity(cookie) {
	const response = await fetch(internal + '/api/sync/identity', {
		headers: { cookie }, redirect: 'manual', signal: AbortSignal.timeout(4_000)
	});
	if (!response.ok) return;
	const data = await response.json();
	if (data.protocol === 1 && typeof data.workspaceId === 'string' && typeof data.head === 'string') return data;
}

const server = createServer((request, response) => {
	// Slack signs the original bytes. Its dedicated endpoint verifies that signature before parsing.
	if (request.method === 'POST' && request.url === '/api/webhooks/slack'
		&& request.headers['content-type']?.split(';')[0] === 'application/x-www-form-urlencoded') {
		request.headers['content-type'] = 'application/octet-stream';
	}
	handler(request, response);
});

let upgrading = 0;
server.on('upgrade', async (request, socket, readAhead) => {
	socket.on('error', () => socket.destroy());
	if (request.url !== '/api/sync/stream' || request.headers.origin !== origin || !request.headers.cookie) {
		socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
		return;
	}
	if (sessions.size + upgrading >= maxSockets) {
		socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
		return;
	}
	upgrading++;
	try {
		const account = await identity(request.headers.cookie);
		if (!account || socket.destroyed) {
			socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
			return;
		}
		stream.handleUpgrade(request, socket, readAhead, (client) => {
			const maxAge = setTimeout(() => client.terminate(), 60_000);
			sessions.set(client, { workspaceId: account.workspaceId, cookie: request.headers.cookie, head: account.head });
			client.once('close', () => { clearTimeout(maxAge); sessions.delete(client); });
			client.on('error', () => client.terminate());
			client.on('message', () => client.close(1008));
			client.send(JSON.stringify({ head: account.head }));
		});
	} catch {
		socket.destroy();
	} finally { upgrading--; }
});

let polling = false;
const poller = setInterval(async () => {
	if (polling || !sessions.size) return;
	polling = true;
	try {
		const representatives = new Map();
		for (const [client, session] of sessions) representatives.set(session.workspaceId, { client, session });
		await Promise.all([...representatives.values()].map(async ({ client, session }) => {
			const account = await identity(session.cookie).catch(() => null);
			if (account === null) return;
			if (!account || account.workspaceId !== session.workspaceId) { client.close(1008); return; }
			for (const [peer, current] of sessions) {
				if (current.workspaceId !== session.workspaceId || current.head === account.head || peer.readyState !== WebSocket.OPEN) continue;
				if (peer.bufferedAmount > 1024) { peer.terminate(); continue; }
				peer.send(JSON.stringify({ head: account.head }));
				current.head = account.head;
			}
		}));
	} finally { polling = false; }
}, 2_500);

for (const signal of ['SIGINT', 'SIGTERM']) {
	process.once(signal, () => {
		clearInterval(poller);
		for (const client of sessions.keys()) client.terminate();
		stream.close();
		server.close(() => process.exit(0));
		setTimeout(() => {
			server.closeAllConnections();
			process.exit(0);
		}, 9_000).unref();
	});
}
server.listen(port, host, () => console.log('Listening on ' + internal));
