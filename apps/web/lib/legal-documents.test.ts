import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COOKIE_POLICY_VERSION } from "./cookie-consent";

describe("legal documents", () => {
  it("keeps public pages free of preparation notes without removing user rights", () => {
    const privacy = readFileSync(
      new URL("../../../docs/legal/percentplus-privacy-policy.md", import.meta.url),
      "utf8"
    );
    const cookies = readFileSync(
      new URL("../../../docs/legal/percentplus-cookies.md", import.meta.url),
      "utf8"
    );
    for (const text of [privacy, cookies]) {
      expect(text).not.toMatch(/на согласовании|до релиза|не настроен|текущем коде|до запуска|редакция для согласования/i);
      expect(text).toContain("personal@procentplus.ru");
      expect(text).toContain("info@procentplus.ru");
      expect(text).not.toContain("percentplus.ru");
    }
    expect(privacy).toContain("не разрешает передачу неопределённому кругу лиц");
    expect(privacy).toContain("отозвать согласие");
    expect(privacy).toContain("Бессрочное хранение");
    expect(cookies).toContain("не стирает автоматически");
  });

  it("keeps the cookie document aligned with the consent version", () => {
    const text = readFileSync(
      new URL("../../../docs/legal/percentplus-cookies.md", import.meta.url),
      "utf8"
    );
    expect(text).toContain(`Версия: ${COOKIE_POLICY_VERSION}.`);
    expect(text).toContain("180 дней");
    expect(text).toContain("не стирает автоматически");
  });

  it("does not present unconfirmed release conditions as completed", () => {
    const text = readFileSync(
      new URL("../../../docs/legal/percentplus-privacy-policy.release-candidate.md", import.meta.url),
      "utf8"
    );
    expect(text).toContain("не является утверждённой релизной политикой");
    expect(text).toContain("третье лицо");
    expect(text).toContain("не разрешает передачу неопределённому кругу лиц");
    expect(text).toContain("сама по себе не выполняет удаление");
  });
});
