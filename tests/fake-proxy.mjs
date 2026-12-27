// A forward proxy for exact-host fixtures: HTTPS through CONNECT tunnels,
// optionally requiring Basic credentials. It
// records what a real proxy sees: tunnel targets and Proxy-Authorization, never
// the TLS content inside a tunnel.
import { Buffer } from 'node:buffer';
import { once } from 'node:events';
import http from 'node:http';
import net from 'node:net';

const REQUIRED = 'HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="fixture"\r\nContent-Length: 0\r\n\r\n';

/** @param {{credentials?: string}} [options] "user:password" the proxy demands */
export async function fakeProxy({ credentials } = {}) {
  const events = [];
  const sockets = new Set();
  const expected = credentials ? 'Basic ' + Buffer.from(credentials, 'utf8').toString('base64') : null;
  const allowed = header => !expected || header === expected;
  const track = socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); return socket; };
  const server = http.createServer((request, response) => {
    // Azure DevOps is reached over HTTPS alone: a plain request is recorded, for the fixture to fail on, and refused.
    events.push({ type: 'http', target: request.url });
    response.writeHead(502);
    response.end();
  });
  server.on('connect', (request, socket, head) => {
    track(socket);
    let upstream;
    // Bun 1.4.4 resets the connection after a refused tunnel; a client reset is not a fixture failure.
    socket.on('error', () => upstream?.destroy());
    const header = request.headers['proxy-authorization'] ?? null;
    events.push({ type: 'connect', target: request.url, proxyAuthorization: header, authorization: request.headers.authorization ?? null });
    if (!allowed(header)) { socket.end(REQUIRED); return; }
    const split = request.url.lastIndexOf(':');
    upstream = track(net.connect(Number(request.url.slice(split + 1)), request.url.slice(0, split).replace(/^\[|\]$/g, ''), () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head?.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    }));
    upstream.on('error', () => socket.destroy());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    events,
    async close() {
      for (const socket of sockets) socket.destroy();
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    },
  };
}
