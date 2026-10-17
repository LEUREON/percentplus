"use client";
import { createContext, useContext } from "react";
import type { FilterInsight } from "../../lib/deposit-filter-index";
import type { FacetSelection } from "../../lib/deposit-facets";
import { depositResultCountLabel, type DepositResultView } from "../../lib/deposit-result-view";
export const DepositFilterInsightContext = createContext<{
  insight: FilterInsight | null;
  computing: boolean;
  resultView: DepositResultView;
}>({ insight: null, computing: false, resultView: "rates" });
export const useDepositFilterInsight = () => useContext(DepositFilterInsightContext);
export function DepositFilterRecovery({
  onChange
}: {
  onChange: (selection: FacetSelection) => void;
}) {
  const { insight, computing, resultView } = useDepositFilterInsight();
  if (computing || !insight || insight.count !== 0) return null;
  return (
    <aside className="deposit-filter-recovery" aria-live="polite">
      <strong>Эти условия не встречаются вместе</strong>
      <p>
        {insight.recoveries.length
          ? "Можно изменить условия, сохранив остальные параметры."
          : "Попробуйте другую сумму или срок. Автоматически мы ничего не меняем."}
      </p>
      <div>
        {insight.recoveries.map((recovery) => (
          <button type="button" key={recovery.label} onClick={() => onChange(recovery.selection)}>
            {recovery.label}
            <b>
              {recovery.count} {depositResultCountLabel(recovery.count, resultView)}
            </b>
          </button>
        ))}
      </div>
    </aside>
  );
}
