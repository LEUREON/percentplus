"use client";

import { MoneyInput } from "@bank-scanner/ui/money-input";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { SiteSelect } from "./site-select";

const depositTerms = [
  { label: "3 месяца", value: "90" },
  { label: "6 месяцев", value: "181" },
  { label: "1 год", value: "365" },
  { label: "2 года", value: "730" },
  { label: "3 года", value: "1095" }
];

const investTerms = [
  { label: "До 6 мес.", value: "6" },
  { label: "До 1 года", value: "12" },
  { label: "1–3 года", value: "36" },
  { label: "Более 3 лет", value: "60" }
];

const amountPresets = [
  { label: "300 тыс. ₽", value: "300000" },
  { label: "500 тыс. ₽", value: "500000" },
  { label: "1 млн ₽", value: "1000000" },
  { label: "3 млн ₽", value: "3000000" }
];

const riskLevels = [
  { label: "Любой риск", value: "" },
  { label: "Низкий (минимальный)", value: "low" },
  { label: "Средний (сбалансированный)", value: "medium" },
  { label: "Высокий (максимальный)", value: "high" }
];

export function QuickProductSelector() {
  const router = useRouter();
  const [tab, setTab] = useState<"deposits" | "investments">("deposits");
  const [amount, setAmount] = useState("1000000");
  const [term, setTerm] = useState("365");
  const [investTerm, setInvestTerm] = useState("12");
  const [riskLevel, setRiskLevel] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (tab === "deposits") {
      router.push(`/deposits?amount=${amount}&termDays=${term}`);
    } else {
      const params = new URLSearchParams({ amount });
      if (investTerm) params.set("horizonMonths", investTerm);
      if (riskLevel) params.set("riskLevel", riskLevel);
      router.push(`/investments?${params}`);
    }
  }

  return (
    <div className="hp-widget">
      <div className="hp-widget__tabs">
        <button
          className={`hp-widget__tab${tab === "deposits" ? " is-active" : ""}`}
          onClick={() => setTab("deposits")}
          type="button"
        >
          <svg
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            viewBox="0 0 20 20"
          >
            <path d="M3 7.5 10 4l7 3.5M4.5 9v7m4-7v7m3-7v7m4-7v7M3 16h14" strokeLinecap="round" />
          </svg>
          Вклады
        </button>
      </div>

      <form className="hp-widget__form" onSubmit={handleSubmit}>
        {/* Amount Field */}
        <div className="hp-widget__field">
          <div className="hp-widget__field-head">
            <span>Сумма подбора</span>
          </div>
          <div className="hp-widget__input-wrap">
            <MoneyInput
              inputMode="numeric"
              min="1"
              onValueChange={setAmount}
              placeholder="1 000 000"
              value={amount}
            />
            <i>₽</i>
          </div>
          {/* Presets */}
          <div className="hp-widget__amount-presets">
            {amountPresets.map((p) => (
              <button
                className={`hp-widget__preset-btn${amount === p.value ? " is-active" : ""}`}
                key={p.value}
                onClick={() => setAmount(p.value)}
                type="button"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Term / Horizon Field */}
        {tab === "deposits" ? (
          <div className="hp-widget__field">
            <span>Срок вклада</span>
            <div className="hp-widget__chips">
              {depositTerms.map((t) => (
                <button
                  className={`hp-widget__chip${term === t.value ? " is-active" : ""}`}
                  key={t.value}
                  onClick={() => setTerm(t.value)}
                  type="button"
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="hp-widget__field">
              <span>Горизонт инвестирования</span>
              <div className="hp-widget__chips">
                {investTerms.map((t) => (
                  <button
                    className={`hp-widget__chip${investTerm === t.value ? " is-active" : ""}`}
                    key={t.value}
                    onClick={() => setInvestTerm(t.value)}
                    type="button"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="hp-widget__field">
              <span>Допустимый риск</span>
              <div className="hp-widget__select-wrap">
                <SiteSelect
                  ariaLabel="Допустимый риск"
                  menuAriaLabel="Выберите допустимый риск"
                  onValueChange={setRiskLevel}
                  options={riskLevels}
                  value={riskLevel}
                />
              </div>
            </div>
          </>
        )}

        <button className="hp-widget__submit" type="submit">
          <span>Рассчитать и подобрать</span>
          <svg
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            viewBox="0 0 20 20"
          >
            <path d="M4 10h12m-5-5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </form>
    </div>
  );
}
