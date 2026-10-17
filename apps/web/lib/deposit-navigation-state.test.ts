import { describe, it, expect } from "vitest";
import { DepositNavigationState, mergeDepositNavigation } from "./deposit-navigation-state";
describe("overlapping catalog navigation", () => {
  it("merges amount and search requests in either order before the browser URL commits", () => {
    for (const order of [
      ["q", "amount"],
      ["amount", "q"]
    ]) {
      const state = new DepositNavigationState(),
        current = "amount=500000&currency=RUB";
      for (const key of order) {
        const next = state.read(current);
        next.set(key, key === "q" ? "vtb" : "300000");
        state.stage(current, next);
      }
      const latest = state.read(current);
      expect(latest.get("q")).toBe("vtb");
      expect(latest.get("amount")).toBe("300000");
      expect(state.read(latest.toString()).toString()).toBe(latest.toString());
    }
  });
  it("recognizes an intermediate response without losing the latest intent", () => {
    const state = new DepositNavigationState();
    state.stage("amount=500000", new URLSearchParams("amount=500000&q=vtb"));
    state.stage("amount=500000", new URLSearchParams("amount=300000&q=vtb"));
    expect(state.read("amount=500000&q=vtb").get("amount")).toBe("300000");
  });
  it("uses the latest value for repeated edits and resets on history navigation", () => {
    const state = new DepositNavigationState();
    state.stage("", new URLSearchParams("q=old"));
    const next = state.read("");
    next.set("q", "new");
    state.stage("", next);
    expect(state.read("").get("q")).toBe("new");
    state.reset();
    expect(state.read("").has("q")).toBe(false);
  });
  it("does not carry stale parameters onto an unrelated navigation", () => {
    const state = new DepositNavigationState();
    state.stage("amount=500000", new URLSearchParams("amount=300000&q=vtb"));
    expect(state.read("currency=USD").toString()).toBe("currency=USD");
  });
  it("changes the requested view while preserving a pending amount and search", () => {
    const params = mergeDepositNavigation(
      "amount=500000",
      "amount=500000&view=products",
      new URLSearchParams("amount=300000&q=vtb"),
      ["view", "p", "cursor"]
    );
    expect(params.get("amount")).toBe("300000");
    expect(params.get("q")).toBe("vtb");
    expect(params.get("view")).toBe("products");
    expect(
      mergeDepositNavigation("amount=500000", "amount=500000", params, ["view"]).has("view")
    ).toBe(false);
  });
  it("removes a selected filter without reverting other pending parameters", () => {
    const params = mergeDepositNavigation(
      "filter=rate:fixed&filter=client:new_customer&amount=500000",
      "filter=rate:fixed&amount=500000",
      new URLSearchParams("filter=rate:fixed&filter=client:new_customer&amount=300000&q=vtb")
    );
    expect(params.getAll("filter")).toEqual(["rate:fixed"]);
    expect(params.get("amount")).toBe("300000");
    expect(params.get("q")).toBe("vtb");
  });
});
