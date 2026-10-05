import { describe, expect, it } from "vitest";
import { isPublicAddress, safeHttp } from "./safe-http.js";
describe("document network boundaries", () => {
  it.each([
    "127.0.0.1",
    "10.0.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "0.0.0.0",
    "100.64.0.1",
    "::1",
    "::ffff:127.0.0.1",
    "fc00::1",
    "fe80::1",
    "224.0.0.1"
  ])("blocks %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
  it("allows public addresses", () => {
    expect(isPublicAddress("8.8.8.8")).toBe(true);
  });
  it("rejects local URLs before connecting", async () => {
    await expect(safeHttp("http://127.0.0.1/private")).rejects.toThrow("локальным");
  });
  it("rejects non-HTTP schemes", async () => {
    await expect(safeHttp("file:///etc/passwd")).rejects.toThrow();
  });
});
