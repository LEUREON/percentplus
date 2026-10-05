import { lookup } from "node:dns/promises";
import { Agent, fetch } from "undici";
import ipaddr from "ipaddr.js";
import { httpUrl } from "./ai-rate-auditor.input.js";

export function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address).range() === "unicast";
  } catch {
    return false;
  }
}

// Pin DNS answers in the connection itself, including every redirect target.
export async function safeHttp(
  urlString: string,
  options: {
    method?: "GET" | "POST";
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    maxBytes?: number;
  } = {}
): Promise<{ status: number; headers: Headers; buffer: Buffer; url?: string }> {
  let url = httpUrl(urlString);
  const signal = AbortSignal.timeout(options.timeoutMs ?? 25000);
  const maxBytes = options.maxBytes ?? 10_485_760;
  for (let redirects = 0; redirects <= 4; redirects++) {
    signal.throwIfAborted();
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const addresses = await Promise.race([
      lookup(host, { all: true }),
      new Promise<never>((_, reject) =>
        signal.addEventListener("abort", () => reject(new Error("Истекло время запроса")), {
          once: true
        })
      )
    ]);
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address)))
      throw new Error("Доступ к локальным и служебным адресам запрещён");
    const dispatcher = new Agent({
      connect: {
        lookup: (_hostname, _options, callback) => {
          // Node can request all addresses for family auto-selection.
          if (_options.all) callback(null, addresses);
          else callback(null, addresses[0]!.address, addresses[0]!.family);
        }
      }
    });
    try {
      const response = await fetch(url, {
        method: options.method ?? "GET",
        ...(options.headers ? { headers: options.headers } : {}),
        ...(options.body ? { body: options.body } : {}),
        signal,
        dispatcher,
        redirect: "manual"
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel();
        if (options.method === "POST")
          throw new Error("Шлюз перенаправляет запрос: укажите конечный HTTPS URL");
        const location = response.headers.get("location");
        if (!location || redirects === 4) throw new Error("Слишком много перенаправлений");
        url = httpUrl(new URL(location, url).href);
        continue;
      }
      if (Number(response.headers.get("content-length") ?? 0) > maxBytes) {
        await response.body?.cancel();
        throw new Error("Ответ превышает лимит размера");
      }
      const chunks: Buffer[] = [];
      let size = 0;
      if (response.body)
        for await (const chunk of response.body) {
          size += chunk.length;
          if (size > maxBytes) throw new Error("Ответ превышает лимит размера");
          chunks.push(Buffer.from(chunk));
        }
      return {
        status: response.status,
        url: url.href,
        headers: new Headers([...response.headers]),
        buffer: Buffer.concat(chunks)
      };
    } finally {
      await dispatcher.destroy();
    }
  }
  throw new Error("Не удалось получить документ");
}
