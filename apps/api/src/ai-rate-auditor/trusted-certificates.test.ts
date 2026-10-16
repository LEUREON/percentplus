import { describe, expect, it, vi } from "vitest";
import { getCACertificates } from "node:tls";
import { trustedCertificates } from "./trusted-certificates.js";
vi.mock("node:tls", () => ({
  getCACertificates: vi.fn((type: string) =>
    type === "default" ? ["node-root", "extra-root"] : ["extra-root", "system-root"]
  )
}));
describe("trusted TLS certificates", () => {
  it("preserves default and extra roots, adds system trust and caches the deduplicated list", () => {
    const first = trustedCertificates();
    expect(first).toEqual(["node-root", "extra-root", "system-root"]);
    expect(trustedCertificates()).toBe(first);
    expect(getCACertificates).toHaveBeenCalledTimes(2);
  });
});
