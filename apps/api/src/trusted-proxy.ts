import { isIP } from "node:net";

// Trust only explicitly configured proxy IPs, never arbitrary forwarded headers.
export function trustedProxyAddresses(value: string | undefined): string[] | false {
  if (!value?.trim()) return false;
  const addresses = value.split(",").map((address) => address.trim());
  if (addresses.some((address) => isIP(address) === 0)) {
    throw new Error("API_TRUSTED_PROXY_IPS must contain explicit IP addresses");
  }
  return addresses;
}
