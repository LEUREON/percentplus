import { lookup } from "node:dns/promises";
import { createServer } from "node:http";
import { connect } from "node:net";
import type { Duplex } from "node:stream";
import { isPublicAddress } from "./safe-http.js";
import { isSberPublicUrl } from "./sber-public-sources.js";

export function sberTunnelHost(authority: string): string | null {
  if (!/^[a-z0-9.-]+:443$/i.test(authority)) return null;
  try {
    const url = new URL(`https://${authority}`);
    return isSberPublicUrl(url) ? url.hostname : null;
  } catch {
    return null;
  }
}

// Chromium keeps its own TLS and cookie handling. Every tunnel is pinned to a public
// address for an explicitly allowed bank host, including connections after redirects.
export async function openSberBrowserConnection(signal: AbortSignal, maxBytes: number) {
  signal.throwIfAborted();
  const sockets = new Set<Duplex>();
  const server = createServer((_request, response) => response.writeHead(403).end());
  let connections = 0;
  let bytes = 0;
  const track = (socket: Duplex) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
  };
  const close = () => {
    for (const socket of sockets) socket.destroy();
    server.close();
  };
  signal.addEventListener("abort", close, { once: true });
  server.on("connection", track);
  server.on("connect", (request, client, head) => {
    const host = sberTunnelHost(request.url ?? "");
    if (!host || ++connections > 30 || signal.aborted) {
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    void lookup(host, { all: true })
      .then((addresses) => {
        if (signal.aborted || client.destroyed) return;
        if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
          client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
          return;
        }
        const upstream = connect({ host: addresses[0]!.address, port: 443 });
        track(upstream);
        upstream.setTimeout(15000, () => upstream.destroy());
        upstream.once("close", () => client.destroy());
        client.once("close", () => upstream.destroy());
        upstream.once("connect", () => {
          client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
          if (head.length) upstream.write(head);
          const count = (data: Buffer) => {
            bytes += data.length;
            if (bytes > maxBytes) close();
          };
          client.on("data", count);
          upstream.on("data", count);
          client.pipe(upstream).pipe(client);
        });
      })
      .catch(() => client.destroy());
  });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    signal.throwIfAborted();
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Не удалось открыть соединение браузера.");
    return {
      server: `http://127.0.0.1:${address.port}`,
      close: () => {
        signal.removeEventListener("abort", close);
        close();
      }
    };
  } catch (error) {
    signal.removeEventListener("abort", close);
    close();
    throw error;
  }
}
