import type { Metadata } from "next";

import { ConsultationIntakePage } from "../components/consultation-intake-page";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getConsultationIntakeConfig } from "../../lib/consultations";
import "../consultation/consultation.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  description: "Финансовая консультация по личному плану, накоплениям и текущему портфелю.",
  title: "Финансовая консультация"
};

export default async function FinancialConsultationPage() {
  const config = await getConsultationIntakeConfig();

  return (
    <>
      <SiteHeader />
      <ConsultationIntakePage
        consentVersion={config.consentVersion}
        description="Разберём текущую ситуацию и поможем составить последовательный план для накоплений, бюджета или портфеля."
        enabled={config.enabled}
        kind="financial"
        operatorName={config.operatorName}
        steps={[
          {
            description: "Расскажите, какую цель хотите решить в первую очередь.",
            title: "Формулируем задачу"
          },
          {
            description: "Специалист уточнит срок, обязательства и ваш уровень риска.",
            title: "Собираем контекст"
          },
          {
            description: "Получаете понятный порядок действий и следующие шаги.",
            title: "Строим план"
          }
        ]}
        title="Личная финансовая консультация"
      />
      <SiteFooter />
    </>
  );
}
