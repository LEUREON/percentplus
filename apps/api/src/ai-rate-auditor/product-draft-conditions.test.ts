import { describe, expect, it } from "vitest";
import { productDraftFixture } from "./fixtures/product-draft.js";
import {
  applyDraftConditionReview,
  prepareDraftConditionReview
} from "./product-draft-conditions.js";

const full = {
  id: "complete",
  title: "Надбавка за «новые деньги»",
  description:
    "Надбавка 3% годовых начисляется на новые деньги: средства, которых не было в банке за 30 дней до открытия вклада. Средства по уже действующим вкладам с этой надбавкой не учитываются."
};
const short = {
  id: "summary",
  title: "Новые деньги",
  description: "Новые деньги, которых не было в банке за 30 дней до открытия вклада (+3% годовых)."
};
const plan = (merges = [{ keepId: "C1", removeIds: ["C2"] }]) =>
  JSON.stringify({ groups: [{ groupId: "G1", merges }] });
function fixture() {
  const { original } = productDraftFixture();
  original.rates.forEach((row) => {
    row.conditions = [];
  });
  original.rates[0]!.conditions = [structuredClone(full), structuredClone(short)];
  return original;
}

describe("draft condition reconciliation", () => {
  it("removes exact text duplicates with different IDs without conflating different titles or values", () => {
    const values = fixture();
    values.rates[0]!.conditions = [
      full,
      { ...full, id: "other", title: "  НАДБАВКА за «новые деньги»  " },
      short
    ];
    const prepared = prepareDraftConditionReview(values);
    expect(prepared.removed).toBe(1);
    expect(values.rates[0]!.conditions!.map((item) => item.id)).toEqual(["complete", "summary"]);
    expect(prepared.groups).toHaveLength(1);
  });
  it("reviews repeated bundles once but removes a redundant summary separately within each rate", () => {
    const values = fixture();
    values.rates[1]!.conditions = [
      { ...full, id: "full-2" },
      { ...short, id: "short-2" }
    ];
    const { groups } = prepareDraftConditionReview(values);
    expect(groups).toHaveLength(1);
    expect(applyDraftConditionReview(values, groups, plan())).toBe(2);
    expect(values.rates[0]!.conditions).toEqual([full]);
    expect(values.rates[1]!.conditions).toEqual([{ ...full, id: "full-2" }]);
    expect(values.rates[2]!.conditions).toEqual([]);
  });
  it("keeps genuinely different eligibility, channels, subscriptions, exclusions and negations", () => {
    for (const description of [
      "Для зарплатных клиентов: 3% годовых за 30 дней.",
      "Для пенсионеров: 3% годовых за 30 дней.",
      "Открытие только в отделении; 3% годовых за 30 дней.",
      "С подпиской Премиум: 3% годовых за 30 дней.",
      "Средства по действующим вкладам учитываются; 3% годовых за 30 дней."
    ]) {
      const values = fixture();
      values.rates[0]!.conditions![1]!.description = description;
      const before = structuredClone(values);
      const { groups } = prepareDraftConditionReview(values);
      expect(applyDraftConditionReview(values, groups, plan([]))).toBe(0);
      expect(values).toEqual(before);
    }
  });
  it("rejects a model merge when an explicit amount, period, currency, percent or sign would be lost", () => {
    const differingFacts: Array<[string, string]> = [
      [
        "Покупки от 20 000 рублей в месяц, при этом учитываются только операции по карте.",
        "Покупки от 10 000 рублей в месяц."
      ],
      [full.description, "Новые деньги за 90 дней (+3% годовых)."],
      [full.description, "Новые деньги за 30 дней (+4% годовых)."],
      [
        "Открытие от 10 000 рублей, по всем картам банка и только в текущем месяце.",
        "Открытие от 10 000 долларов."
      ],
      [
        "Надбавка +0,4% действует на новые деньги для всех клиентов выбранного банка.",
        "Надбавка -0,4% на новые деньги."
      ],
      ["Срок 30 месяцев по условиям банка на дату открытия вклада в отделении.", "Срок 30 дней."]
    ];
    for (const [keep, remove] of differingFacts) {
      const values = fixture();
      values.rates[0]!.conditions![0]!.description = keep;
      values.rates[0]!.conditions![1]!.description = remove;
      const { groups } = prepareDraftConditionReview(values);
      const before = structuredClone(values);
      expect(applyDraftConditionReview(values, groups, plan())).toBeNull();
      expect(values).toEqual(before);
    }
  });
  it("rejects incomplete, unknown, cyclic, stale or malformed plans without partial deletion", () => {
    const malformed = [
      "broken",
      '{"groups":[]}',
      plan([{ keepId: "missing", removeIds: ["C2"] }]),
      plan([{ keepId: "C1", removeIds: ["C1"] }]),
      plan([
        { keepId: "C1", removeIds: ["C2"] },
        { keepId: "C2", removeIds: ["C1"] }
      ])
    ];
    for (const text of malformed) {
      const values = fixture();
      const { groups } = prepareDraftConditionReview(values);
      const before = structuredClone(values);
      expect(applyDraftConditionReview(values, groups, text)).toBeNull();
      expect(values).toEqual(before);
    }
    const values = fixture();
    const { groups } = prepareDraftConditionReview(values);
    values.rates[0]!.conditions![0]!.description = "Ручная правка";
    const before = structuredClone(values);
    expect(applyDraftConditionReview(values, groups, plan())).toBeNull();
    expect(values).toEqual(before);
  });
});
