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
    const first = trustedCertificates();
    expect(first).toEqual(["node-root", "extra-root", "system-root"]);
    expect(trustedCertificates()).toBe(first);
    expect(getCACertificates).toHaveBeenCalledTimes(2);
  });
  it("adds the verified bank root only to Alfa, VTB and their subdomains", () => {
    for (const host of [
      "alfabank.ru",
      "www.alfabank.ru",
      "ALFABANK.RU.",
      "alfabank.ru.",
      "vtb.ru",
      "www.vtb.ru",
      "VTB.RU.",
      "documents.vtb.ru"
    ]) {
      expect(trustedCertificates(host)).toContain(russianTrustedRootCertificate);
    }
    for (const host of [
      "",
      "example.com",
      "api.openai.com",
      "notalfabank.ru",
      "alfabank.ru.example.com",
      "notvtb.ru",
      "vtb.ru.example.com",
      "vtb.ru-example.com"
    ]) {
      expect(trustedCertificates(host)).not.toContain(russianTrustedRootCertificate);
    }
    expect(trustedCertificates("www.alfabank.ru")).toBe(trustedCertificates("alfabank.ru"));
    expect(trustedCertificates("www.vtb.ru")).toBe(trustedCertificates("vtb.ru"));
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
