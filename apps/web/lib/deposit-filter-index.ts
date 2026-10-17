import {
  facetSelectionClauses,
  type DepositFacetCatalog,
  type FacetSelection
} from "./deposit-facets";
import {
  DEPOSIT_FILTER_CHOICES,
  setFilterChoiceMode,
  selectedFilterChoices
} from "./deposit-filter-choices";
import type { DepositResultView } from "./deposit-result-view";

type Mask = Uint32Array;
export interface FilterRecovery {
  label: string;
  count: number;
  selection: FacetSelection;
}
export interface FilterInsight {
  count: number;
  bankCounts: Record<string, number>;
  choiceCounts: Record<string, { yes: number; no: number; any: number }>;
  recoveries: FilterRecovery[];
}

/** One bit per rate variant. All conditions intersect before products are counted. */
export class DepositFilterIndex {
  private readonly words: number;
  private readonly all: Mask;
  private readonly facets = new Map<string, Mask>();
  private readonly banks = new Map<string, Mask>();
  private readonly channels = new Map<string, Mask>();
  private readonly products: Uint32Array;
  private readonly seen: Uint32Array;
  private stamp = 0;
  constructor(
    readonly catalog: DepositFacetCatalog,
    readonly resultView: DepositResultView = "products"
  ) {
    this.words = Math.ceil(catalog.entries.length / 32);
    this.all = new Uint32Array(this.words).fill(0xffffffff);
    const remainder = catalog.entries.length % 32;
    if (remainder) this.all[this.words - 1] = 0xffffffff >>> (32 - remainder);
    const productIds = new Map<string, number>();
    this.products = new Uint32Array(catalog.entries.length);
    const add = (map: Map<string, Mask>, value: string, index: number) => {
      let mask = map.get(value);
      if (!mask) {
        mask = new Uint32Array(this.words);
        map.set(value, mask);
      }
      mask[index >>> 5]! |= 1 << (index & 31);
    };
    catalog.entries.forEach((entry, index) => {
      if (!Number.isFinite(entry.rate) || entry.rate < 0 || entry.rate > 100)
        this.all[index >>> 5]! &= ~(1 << (index & 31));
      if (!productIds.has(entry.productId)) productIds.set(entry.productId, productIds.size);
      this.products[index] = productIds.get(entry.productId)!;
      entry.facets
        .filter((id) => !id.startsWith("condition:"))
        .forEach((id) => add(this.facets, id, index));
      add(this.banks, entry.bank, index);
      entry.channels.forEach((channel) => add(this.channels, channel, index));
    });
    this.seen = new Uint32Array(productIds.size);
  }
  private union(map: Map<string, Mask>, ids: string[]): Mask {
    const result = new Uint32Array(this.words);
    for (const id of ids) {
      let source = map.get(id);
      if (!source && map === this.facets && id.startsWith("condition:")) {
        source = new Uint32Array(this.words);
        this.catalog.entries.forEach((entry, index) => {
          if (entry.facets.includes(id)) source![index >>> 5]! |= 1 << (index & 31);
        });
        map.set(id, source);
      }
      if (source) for (let word = 0; word < this.words; word++) result[word]! |= source[word]!;
    }
    return result;
  }
  mask(selection: FacetSelection): Mask {
    const result = this.all.slice();
    const clauses = facetSelectionClauses(selection.ids);
    if (
      !clauses ||
      !Number.isFinite(selection.minRate) ||
      !Number.isFinite(selection.maxRate) ||
      selection.minRate < 0 ||
      selection.maxRate > 100 ||
      selection.minRate > selection.maxRate
    )
      return result.fill(0);
    const intersect = (source: Mask, inverse = false) => {
      for (let word = 0; word < this.words; word++)
        result[word]! &= inverse ? ~source[word]! : source[word]!;
    };
    if (selection.banks.length) intersect(this.union(this.banks, selection.banks));
    if (selection.opening)
      intersect(
        this.channels.get(selection.opening === "mobile" ? "online" : selection.opening) ??
          new Uint32Array(this.words)
      );
    for (const clause of clauses) intersect(this.union(this.facets, clause.ids), clause.exclude);
    if (selection.minRate > 0 || selection.maxRate < 100) {
      this.catalog.entries.forEach((entry, index) => {
        if (
          !Number.isFinite(entry.rate) ||
          entry.rate < selection.minRate ||
          entry.rate > selection.maxRate
        )
          result[index >>> 5]! &= ~(1 << (index & 31));
      });
    }
    return result;
  }
  private each(mask: Mask, visit: (index: number) => void) {
    for (let word = 0; word < mask.length; word++) {
      let bits = mask[word]!;
      while (bits) {
        const bit = bits & -bits;
        visit((word << 5) + (31 - Math.clz32(bit)));
        bits = (bits & (bits - 1)) >>> 0;
      }
    }
  }
  private nextStamp() {
    if (++this.stamp >= 0xffffffff) {
      this.seen.fill(0);
      this.stamp = 1;
    }
    return this.stamp;
  }
  countMask(mask: Mask): number {
    if (this.resultView === "rates") {
      let count = 0;
      this.each(mask, () => count++);
      return count;
    }
    const stamp = this.nextStamp();
    let count = 0;
    this.each(mask, (index) => {
      const product = this.products[index]!;
      if (this.seen[product] !== stamp) {
        this.seen[product] = stamp;
        count++;
      }
    });
    return count;
  }
  count(selection: FacetSelection) {
    return this.countMask(this.mask(selection));
  }
  keys(selection: FacetSelection) {
    const result = new Set<string>();
    this.each(this.mask(selection), (index) => result.add(this.catalog.entries[index]!.key));
    return result;
  }
  insights(selection: FacetSelection): FilterInsight {
    const count = this.count(selection);
    const bankCounts: Record<string, number> = Object.create(null);
    const stamp = this.nextStamp();
    this.each(this.mask({ ...selection, banks: [] }), (index) => {
      const product = this.products[index]!;
      if (this.resultView === "products" && this.seen[product] === stamp) return;
      this.seen[product] = stamp;
      const bank = this.catalog.entries[index]!.bank;
      bankCounts[bank] = (bankCounts[bank] ?? 0) + 1;
    });
    const choiceCounts: FilterInsight["choiceCounts"] = {};
    for (const choice of DEPOSIT_FILTER_CHOICES) {
      choiceCounts[choice.id] = {
        yes: this.count({ ...selection, ids: setFilterChoiceMode(choice, selection.ids, "yes") }),
        no: this.count({ ...selection, ids: setFilterChoiceMode(choice, selection.ids, "no") }),
        any: this.count({ ...selection, ids: setFilterChoiceMode(choice, selection.ids, "any") })
      };
    }
    return { count, bankCounts, choiceCounts, recoveries: count ? [] : this.recoveries(selection) };
  }
  recoveries(selection: FacetSelection): FilterRecovery[] {
    type Relaxation = { label: string; apply: (selection: FacetSelection) => FacetSelection };
    const relaxations: Relaxation[] = selectedFilterChoices(selection.ids, this.catalog).map(
      (choice) => ({
        label: `Убрать «${choice.label}»`,
        apply: (state) => ({ ...state, ids: state.ids.filter((id) => !choice.ids.includes(id)) })
      })
    );
    if (selection.banks.length)
      relaxations.push({
        label: "Искать во всех банках",
        apply: (state) => ({ ...state, banks: [] })
      });
    if (selection.opening)
      relaxations.push({
        label: "Любой способ открытия",
        apply: (state) => ({ ...state, opening: "" })
      });
    if (selection.minRate > 0 || selection.maxRate < 100)
      relaxations.push({
        label: "Не ограничивать ставку",
        apply: (state) => ({ ...state, minRate: 0, maxRate: 100 })
      });
    const results: FilterRecovery[] = [];
    for (const relaxation of relaxations.slice(0, 32)) {
      const next = relaxation.apply(selection);
      const count = this.count(next);
      if (count) results.push({ label: relaxation.label, count, selection: next });
    }
    if (!results.length) {
      const candidates = relaxations.slice(0, 12);
      for (let a = 0; a < candidates.length; a++)
        for (let b = a + 1; b < candidates.length; b++) {
          const next = candidates[b]!.apply(candidates[a]!.apply(selection));
          const count = this.count(next);
          if (count)
            results.push({
              label: `${candidates[a]!.label} и ${candidates[b]!.label.toLocaleLowerCase("ru")}`,
              count,
              selection: next
            });
        }
    }
    return results.sort((a, b) => b.count - a.count).slice(0, 3);
  }
}
