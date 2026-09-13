import { describe, expect, it } from "vitest";
import { trustedProxyAddresses } from "./trusted-proxy.js";

describe("trusted proxy addresses", () => {
  it("does not trust forwarded headers by default", () => {
    expect(trustedProxyAddresses(undefined)).toBe(false);
    expect(trustedProxyAddresses(" ")).toBe(false);
  });
  it("accepts explicit proxy addresses", () => {
    expect(trustedProxyAddresses("172.30.50.2, ::1")).toEqual(["172.30.50.2", "::1"]);
  });
  it.each(["true", "0.0.0.0/0", "loopback", "proxy", "172.30.50.2,"])(
    "rejects broad or invalid trust: %s",
    (value) => expect(() => trustedProxyAddresses(value)).toThrow()
  );
});
