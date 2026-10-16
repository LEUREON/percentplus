import { getCACertificates } from "node:tls";

let certificates: string[] | undefined;

// Keep Node/extra roots and add certificates explicitly trusted by the OS.
// This does not trust a certificate supplied by the remote server.
export function trustedCertificates(): string[] {
  return (certificates ??= [
    ...new Set([...getCACertificates("default"), ...getCACertificates("system")])
  ]);
}
