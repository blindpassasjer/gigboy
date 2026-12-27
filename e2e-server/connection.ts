import http from 'node:http';
import type { AddressInfo, Socket } from 'node:net';

const SERVER_PORT = 6170;

/**
 * One device's connection to the server, which can be cut or left hanging. A small proxy, because
 * the browser's own offline switch also tells the app that it is offline: at a venue the phone
 * usually has "a connection", just not one that gets anywhere.
 */
export interface Connection {
  url: string;
  /** `down`: refused at once. `stalled`: accepted, but nothing ever comes back. */
  set(state: 'up' | 'down' | 'stalled'): void;
  /** From here on the device finds a new version of the app: a service worker that differs. */
  publishUpdate(): void;
  close(): Promise<void>;
}

export async function openConnection(): Promise<Connection> {
  let state: 'up' | 'down' | 'stalled' = 'up';
  let version = 0;
  const sockets = new Set<Socket>();
  // An address of its own, so the sign-in limit counts each device by itself.
  const address = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`;

  const proxy = http.createServer((req, res) => {
    if (state === 'stalled') return;
    const updated = version > 0 && req.url === '/sw.js';
    if (updated) {
      // The whole file, uncompressed, so there is something to add to.
      delete req.headers['if-none-match'];
      delete req.headers['if-modified-since'];
      delete req.headers['accept-encoding'];
    }
    const upstream = http.request(
      { port: SERVER_PORT, host: 'localhost', method: req.method, path: req.url, headers: { ...req.headers, 'x-forwarded-for': address } },
      (answer) => {
        if (updated) {
          delete answer.headers['content-length'];
          delete answer.headers.etag;
        }
        res.writeHead(answer.statusCode!, answer.headers);
        answer.pipe(res, { end: !updated });
        if (updated) answer.on('end', () => res.end(`\n// version ${version}`));
      },
    );
    upstream.on('error', () => res.destroy());
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });
  proxy.on('connection', (socket) => {
    if (state === 'down') {
      socket.destroy();
      return;
    }
    sockets.add(socket);
    socket.on('error', () => undefined);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => { proxy.listen(0, 'localhost', resolve); });

  const drop = () => sockets.forEach((socket) => socket.destroy());
  return {
    url: `http://localhost:${(proxy.address() as AddressInfo).port}`,
    set(next) {
      state = next;
      if (next !== 'up') drop();
    },
    publishUpdate() { version += 1; },
    close: () => new Promise((resolve) => {
      proxy.close(() => resolve());
      drop();
    }),
  };
}
