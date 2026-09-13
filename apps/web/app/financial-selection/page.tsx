import type { Metadata } from "next";

import { ConsultationIntakePage } from "../components/consultation-intake-page";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getConsultationIntakeConfig } from "../../lib/consultations";
import "../consultation/consultation.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  description: "Персональный подбор вкладов и инвестиционных продуктов под цели и риск клиента.",
  title: "Финансовый подбор"
};

export default async function FinancialSelectionPage() {
  const config = await getConsultationIntakeConfig();

  return (
    <>
      <SiteHeader />
      <ConsultationIntakePage
        consentVersion={config.consentVersion}
        description="Ответьте на несколько вопросов — специалист подготовит варианты под вашу цель."
        enabled={config.enabled}
        kind="financial_selection"
        operatorName={config.operatorName}
        steps={[
          {
            description: "Выбираете, что хотите подобрать, и оставляете контакты.",
            title: "Опишите цель"
          },
          {
            description: "Уточняем срок, доступ к деньгам и комфортный уровень риска.",
            title: "Сверяем параметры"
          },
          {
            description: "Получаете варианты и можете принять решение в удобное время.",
            title: "Сравниваем условия"
          }
        ]}
        title="Подбор финансовых продуктов"
      />
      <SiteFooter />
    </>
  );
}
