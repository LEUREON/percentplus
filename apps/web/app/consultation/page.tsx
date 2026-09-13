import Link from "next/link";
import type { Metadata } from "next";

import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { SystemIcon, type SystemIconName } from "../components/system-icon";
import { pageMetadata } from "../../lib/site-settings";
import "./consultation.css";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("consultation");
}

type ConsultationKind = "financial" | "selection";

const CONSULTATION_ICONS: Record<ConsultationKind, SystemIconName> = {
  financial: "support",
  selection: "wallet"
};

function ConsultationChoice({
  action,
  description,
  href,
  kind,
  number,
  title
}: {
  action: string;
  description: string;
  href: string;
  kind: ConsultationKind;
  number: string;
  title: string;
}) {
  return (
    <Link className="consultation-v2-card" href={href}>
      <span className="consultation-v2-card__number">{number}</span>
      <span aria-hidden="true" className="consultation-v2-card__icon">
        <SystemIcon name={CONSULTATION_ICONS[kind]} size="lg" />
      </span>
      <span className="consultation-v2-card__copy">
        <h2>{title}</h2>
        <p>{description}</p>
      </span>
      <span className="consultation-v2-card__arrow" aria-hidden="true">
        <SystemIcon name="chevronRight" size="md" />
      </span>
      <span className="consultation-v2-card__action">
        {action}
        <SystemIcon name="chevronRight" size="sm" />
      </span>
    </Link>
  );
}

const processSteps = [
  {
    description: "Определите, что вас интересует: подбор продуктов или консультация.",
    title: "Выберите направление"
  },
  {
    description: "Расскажите о ситуации и оставьте удобный способ связи.",
    title: "Ответьте на вопросы"
  },
  {
    description: "Специалист изучит заявку и свяжется с вами в рабочее время.",
    title: "Получите обратную связь"
  }
];

export default function ConsultationPage() {
  return (
    <>
      <SiteHeader />
      <main className="consultation-v2-hub">
        <section aria-labelledby="consultation-title" className="consultation-v2-hero">
          <div className="catalog-container">
            <h1 id="consultation-title">Консультации без сложных формулировок</h1>
            <p>Выберите задачу — покажем, что уточнить, и передадим заявку специалисту.</p>
          </div>
        </section>

        <section aria-label="Направления консультаций" className="consultation-v2-choices">
          <div className="catalog-container consultation-v2-choices__grid">
            <ConsultationChoice
              action="Перейти к подбору"
              description="Сравним вклады и инвестиционные решения под вашу сумму, срок и цель."
              href="/financial-selection"
              kind="selection"
              number="01"
              title="Подбор финансовых продуктов"
            />
            <ConsultationChoice
              action="Перейти к консультации"
              description="Разберём бюджет, накопления, финансовый план или текущий портфель."
              href="/financial-consultation"
              kind="financial"
              number="02"
              title="Личная финансовая консультация"
            />
          </div>
        </section>

        <section aria-labelledby="consultation-process-title" className="consultation-v2-process">
          <div className="catalog-container">
            <h2 id="consultation-process-title">Как всё проходит</h2>
            <ol>
              {processSteps.map((step, index) => (
                <li key={step.title}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
