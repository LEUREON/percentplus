import { getCACertificates } from "node:tls";
import { russianTrustedRootCertificate } from "./bank-source-certificate.js";

let certificates: string[] | undefined;
let alfaCertificates: string[] | undefined;

// Keep Node/extra roots and add certificates explicitly trusted by the OS.
// This does not trust a certificate supplied by the remote server.
export function trustedCertificates(hostname = ""): string[] {
  certificates ??= [...new Set([...getCACertificates("default"), ...getCACertificates("system")])];
  // Use the independently verified root only for Alfa's own hostnames. Re-evaluate
  // on every redirect; other banks and model providers keep their usual trust store.
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host === "alfabank.ru" || host.endsWith(".alfabank.ru")) {
    return (alfaCertificates ??= [...new Set([...certificates, russianTrustedRootCertificate])]);
  }
  return certificates;
}
