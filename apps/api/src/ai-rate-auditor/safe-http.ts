import { lookup } from "node:dns/promises";
import { Agent, fetch } from "undici";
import ipaddr from "ipaddr.js";
import { networkError, type NetworkPhase } from "./audit-request-error.js";
import { httpUrl, sourceHttpUrl } from "./ai-rate-auditor.input.js";
import { trustedCertificates } from "./trusted-certificates.js";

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
    followRedirects?: boolean;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    maxBytes?: number;
    signal?: AbortSignal;
  } = {}
): Promise<{ status: number; headers: Headers; buffer: Buffer; url?: string }> {
  let url = options.method === "POST" ? httpUrl(urlString) : sourceHttpUrl(urlString);
  const timeoutMs = options.timeoutMs ?? 40000;
  const startedAt = Date.now();
  const controller = new AbortController();
  const signal = options.signal
    ? AbortSignal.any([controller.signal, options.signal])
    : controller.signal;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let phase: NetworkPhase = "dns";
  try {
    const maxBytes = options.maxBytes ?? 10_485_760;
    for (let redirects = 0; redirects <= 4; redirects++) {
      signal.throwIfAborted();
      const host = url.hostname.replace(/^\[|\]$/g, "");
      phase = "dns";
      const addresses = await new Promise<Array<{ address: string; family: number }>>(
        (resolve, reject) => {
          const abort = () => {
            signal.removeEventListener("abort", abort);
            reject(new Error("Request aborted"));
          };
          signal.addEventListener("abort", abort, { once: true });
          void lookup(host, { all: true })
            .then(resolve, reject)
            .finally(() => {
              signal.removeEventListener("abort", abort);
            });
          if (signal.aborted) abort();
        }
      );
      signal.throwIfAborted();
      if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address)))
        throw new Error("Доступ к локальным и служебным адресам запрещён");
      const dispatcher = new Agent({
        connectTimeout: Math.min(30000, timeoutMs),
        headersTimeout: timeoutMs,
        bodyTimeout: timeoutMs,
        connect: {
          ca: trustedCertificates(options.method === "POST" ? "model" : "source"),
          lookup: (_hostname, _options, callback) => {
            // Node can request all addresses for family auto-selection.
            if (_options.all) callback(null, addresses);
            else callback(null, addresses[0]!.address, addresses[0]!.family);
          }
        }
      });
      try {
        phase = "headers";
        const response = await fetch(url, {
          method: options.method ?? "GET",
          ...(options.headers ? { headers: options.headers } : {}),
          ...(options.body ? { body: options.body } : {}),
          signal,
          dispatcher,
          redirect: "manual"
        });
        if (
          options.followRedirects !== false &&
          [301, 302, 303, 307, 308].includes(response.status)
        ) {
          await response.body?.cancel();
          if (options.method === "POST")
            throw new Error("Шлюз перенаправляет запрос: укажите конечный HTTPS URL");
          const location = response.headers.get("location");
          if (!location || redirects === 4) throw new Error("Слишком много перенаправлений");
          url = sourceHttpUrl(new URL(location, url).href);
          continue;
        }
        if (Number(response.headers.get("content-length") ?? 0) > maxBytes) {
          await response.body?.cancel();
          throw new Error("Ответ превышает лимит размера");
        }
        phase = "body";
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
  } catch (error) {
    options.signal?.throwIfAborted();
    throw networkError(error, phase, timeoutMs, Date.now() - startedAt, signal.aborted) ?? error;
  } finally {
    clearTimeout(timer);
  }
}
