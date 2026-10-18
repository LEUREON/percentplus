import { describe, expect, it, vi } from "vitest";
import { getCACertificates } from "node:tls";
import { X509Certificate } from "node:crypto";
import { trustedCertificates } from "./trusted-certificates.js";
import { russianTrustedRootCertificate } from "./bank-source-certificate.js";
vi.mock("node:tls", () => ({
  getCACertificates: vi.fn((type: string) =>
    type === "default" ? ["node-root", "extra-root"] : ["extra-root", "system-root"]
  )
}));
describe("trusted TLS certificates", () => {
  it("preserves default and extra roots, adds system trust and caches the deduplicated list", () => {
    const first = trustedCertificates("model");
    expect(first).toEqual(["node-root", "extra-root", "system-root"]);
    expect(trustedCertificates("model")).toBe(first);
    expect(getCACertificates).toHaveBeenCalledTimes(2);
  });
  it("adds the verified root to all source requests without changing model trust", () => {
    const source = trustedCertificates("source");
    expect(source).toEqual([
      "node-root",
      "extra-root",
      "system-root",
      russianTrustedRootCertificate
    ]);
    expect(trustedCertificates("source")).toBe(source);
    expect(trustedCertificates("model")).not.toContain(russianTrustedRootCertificate);
  });
  it("pins the official CA certificate, not a leaf or an unverified intermediate", () => {
    const cert = new X509Certificate(russianTrustedRootCertificate);
    expect(cert.ca).toBe(true);
    expect(cert.subject).toBe(cert.issuer);
    expect(cert.verify(cert.publicKey)).toBe(true);
    expect(cert.fingerprint256).toBe(
      "D2:6D:2D:02:31:B7:C3:9F:92:CC:73:85:12:BA:54:10:35:19:E4:40:5D:68:B5:BD:70:3E:97:88:CA:8E:CF:31"
    );
  });
});
