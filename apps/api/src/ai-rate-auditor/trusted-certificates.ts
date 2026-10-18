import { getCACertificates } from "node:tls";
import { russianTrustedRootCertificate } from "./bank-source-certificate.js";

let certificates: string[] | undefined;
let sourceCertificates: string[] | undefined;

// Keep Node/extra roots and add certificates explicitly trusted by the OS.
// This does not trust a certificate supplied by the remote server.
export function trustedCertificates(purpose: "source" | "model"): string[] {
  certificates ??= [...new Set([...getCACertificates("default"), ...getCACertificates("system")])];
  // Any public source (including documents on another domain) can use this CA.
  // Model requests retain the configured Node/OS trust without the added source root.
  if (purpose === "source") {
    return (sourceCertificates ??= [...new Set([...certificates, russianTrustedRootCertificate])]);
  }
  return certificates;
}
