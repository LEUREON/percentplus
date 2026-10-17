/** Merge overlapping router requests until the latest URL has actually committed. */
export class DepositNavigationState {
  private pending: { target: string; sources: Set<string> } | null = null;
  private key(query: string) {
    return new URLSearchParams(query).toString();
  }
  read(current: string): URLSearchParams {
    const key = this.key(current);
    if (this.pending?.target === key) this.pending = null;
    if (this.pending && this.pending.sources.has(key))
      return new URLSearchParams(this.pending.target);
    this.pending = null;
    return new URLSearchParams(current);
  }
  stage(current: string, target: URLSearchParams) {
    const key = this.key(current);
    const sources =
      this.pending && (this.pending.sources.has(key) || this.pending.target === key)
        ? new Set([...this.pending.sources, this.pending.target, key])
        : new Set([key]);
    this.pending = { target: target.toString(), sources };
  }
  reset() {
    this.pending = null;
  }
}

const state = new DepositNavigationState();
export const DEPOSIT_NAVIGATION_COMMIT = "percentplus:deposit-navigation-commit";
let listening = false;
export function readDepositNavigation(): URLSearchParams {
  if (!listening) {
    window.addEventListener("popstate", () => state.reset());
    listening = true;
  }
  return state.read(window.location.search);
}
export function stageDepositNavigation(params: URLSearchParams) {
  state.stage(window.location.search, params);
}
export function commitDepositNavigation(params: URLSearchParams) {
  stageDepositNavigation(params);
  window.dispatchEvent(new CustomEvent(DEPOSIT_NAVIGATION_COMMIT, { detail: params.toString() }));
}

export function mergeDepositNavigation(
  base: string,
  target: string,
  latest: URLSearchParams,
  forcedKeys: string[] = []
): URLSearchParams {
  const before = new URLSearchParams(base),
    after = new URLSearchParams(target);
  const result = new URLSearchParams(latest);
  for (const key of new Set([...before.keys(), ...after.keys(), ...forcedKeys])) {
    if (
      forcedKeys.includes(key) ||
      JSON.stringify(before.getAll(key)) !== JSON.stringify(after.getAll(key))
    ) {
      result.delete(key);
      after.getAll(key).forEach((value) => result.append(key, value));
    }
  }
  return result;
}
