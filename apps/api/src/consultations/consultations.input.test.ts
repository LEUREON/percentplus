import { describe, expect, it } from "vitest";

import {
  normalizeRussianPhone,
  parseIdempotencyKey,
  parseListQuery,
  parsePublicConsultation,
  parseStatus
} from "./consultations.input.js";

const valid = {
  consents: {
    consultationContact: true,
    documentVersion: "synthetic-2026-07",
    marketing: false,
    personalDataProcessing: true
  },
  kind: "financial_selection",
  name: "Иван Тестовый",
  phone: "8 (999) 000-00-01",
  preferredContactMethod: "phone",
  topics: ["deposit_selection"]
};

describe("consultation input", () => {
  it("normalizes the public payload and Russian phone", () => {
    const parsed = parsePublicConsultation({
      ...valid,
      desiredAmount: "150000.50",
      email: " TEST@EXAMPLE.INVALID "
    });

    expect(parsed.phone).toBe("+79990000001");
    expect(parsed.email).toBe("test@example.invalid");
    expect(normalizeRussianPhone("+7 999 000-00-01")).toBe("+79990000001");
  });

  it("rejects undeclared fields and missing mandatory consent", () => {
    expect(() => parsePublicConsultation({ ...valid, passport: "not allowed" })).toThrow();
    expect(() =>
      parsePublicConsultation({
        ...valid,
        consents: { ...valid.consents, personalDataProcessing: false }
      })
    ).toThrow();
  });

  it("requires an email when email is preferred", () => {
    expect(() => parsePublicConsultation({ ...valid, preferredContactMethod: "email" })).toThrow();
  });

  it("accepts legal topics and requires a meaningful question", () => {
    expect(
      parsePublicConsultation({
        ...valid,
        comment: "Нужно проверить комиссию и условия договора перед обращением в банк.",
        kind: "legal",
        topics: ["contract_review", "fees_and_charges"]
      })
    ).toMatchObject({ kind: "legal", topics: ["contract_review", "fees_and_charges"] });
    expect(() =>
      parsePublicConsultation({ ...valid, kind: "legal", topics: ["deposit_selection"] })
    ).toThrow();
  });

  it("keeps financial selection separate from financial consultation", () => {
    expect(
      parsePublicConsultation({
        ...valid,
        comment: "Нужен план накоплений на крупную покупку в течение трёх лет.",
        kind: "financial",
        topics: ["financial_plan", "savings_strategy"]
      })
    ).toMatchObject({ kind: "financial", topics: ["financial_plan", "savings_strategy"] });
    expect(() =>
      parsePublicConsultation({ ...valid, kind: "financial", topics: ["deposit_selection"] })
    ).toThrow();
    expect(() =>
      parsePublicConsultation({
        ...valid,
        kind: "financial_selection",
        topics: ["financial_plan"]
      })
    ).toThrow();
  });

  it("parses idempotency and cursor pagination", () => {
    expect(parseIdempotencyKey("verification-key-123456")).toBe("verification-key-123456");
    const cursor = Buffer.from(
      JSON.stringify({
        createdAt: "2026-07-31T00:00:00.000Z",
        publicId: "00000000-0000-4000-8000-000000000001"
      })
    ).toString("base64url");
    expect(parseListQuery({ cursor, limit: "25", status: "new" })).toMatchObject({
      limit: 25,
      status: "new"
    });
  });

  it("requires a bounded future contact date when scheduling", () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1_000).toISOString();
    expect(parseStatus({ nextContactAt: future, revision: "2", status: "scheduled" })).toEqual({
      nextContactAt: new Date(future),
      revision: 2n,
      status: "scheduled"
    });
    expect(() => parseStatus({ revision: "2", status: "scheduled" })).toThrow();
    expect(() =>
      parseStatus({ nextContactAt: future, revision: "2", status: "completed" })
    ).toThrow();
  });
});
