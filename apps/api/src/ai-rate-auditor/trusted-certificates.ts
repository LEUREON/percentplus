import { getCACertificates } from "node:tls";
import { russianTrustedRootCertificate } from "./bank-source-certificate.js";

let certificates: string[] | undefined;
let bankCertificates: string[] | undefined;
const bankRootDomains = ["alfabank.ru", "vtb.ru"];

// Keep Node/extra roots and add certificates explicitly trusted by the OS.
// This does not trust a certificate supplied by the remote server.
export function trustedCertificates(hostname = ""): string[] {
  certificates ??= [...new Set([...getCACertificates("default"), ...getCACertificates("system")])];
  // Use the independently verified root only for the listed banks' hostnames. Re-evaluate
  // on every redirect; other banks and model providers keep their usual trust store.
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (bankRootDomains.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
    return (bankCertificates ??= [...new Set([...certificates, russianTrustedRootCertificate])]);
  }
  return certificates;
}
