import { X509Certificate } from "node:crypto";
import { russianTrustedRootCertificate } from "./bank-source-certificate.js";
import { trustedCertificates } from "./trusted-certificates.js";

// Run in the production image at build time and after deployment, without network or DB access.
const certificate = new X509Certificate(russianTrustedRootCertificate);
if (
  !certificate.ca ||
  !certificate.verify(certificate.publicKey) ||
  certificate.fingerprint256 !==
    "D2:6D:2D:02:31:B7:C3:9F:92:CC:73:85:12:BA:54:10:35:19:E4:40:5D:68:B5:BD:70:3E:97:88:CA:8E:CF:31" ||
  Date.now() < Date.parse(certificate.validFrom) ||
  Date.now() >= Date.parse(certificate.validTo) ||
  !trustedCertificates("source").includes(russianTrustedRootCertificate)
) {
  throw new Error("Source CA bundle is missing, expired or does not match the verified root");
}
console.log(`SOURCE_CA_BUNDLE_OK: Russian Trusted Root CA; valid until ${certificate.validTo}`);
