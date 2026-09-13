import Link from "next/link";
import type { ConsultationKind } from "@bank-scanner/contracts/consultations";

import { ConsultationRequestForm } from "./consultation-request-form";
import { SystemIcon, type SystemIconName } from "./system-icon";

type ConsultationStep = {
  description: string;
  title: string;
};

type ConsultationIntakePageProps = {
  consentVersion: string;
  description: string;
  enabled: boolean;
  kind: ConsultationKind;
  operatorName: string;
  steps: ConsultationStep[];
  title: string;
};

const benefits: Array<{
  description: string;
  icon: SystemIconName;
  title: string;
}> = [
  {
    description: "Консультация не требует оплаты.",
    icon: "wallet",
    title: "Бесплатно"
  },
  {
    description: "Свяжемся с вами в ближайшие часы работы.",
    icon: "calendar",
    title: "Ответ в рабочее время"
  },
  {
    description: "Вы получите информацию, а решение принимаете сами.",
    icon: "document",
    title: "Без обязательств"
  }
];

export function ConsultationIntakePage({
  consentVersion,
  description,
  enabled,
  kind,
  operatorName,
  steps,
  title
}: ConsultationIntakePageProps) {
  return (
    <main className={`consultation-v2-intake consultation-v2-intake--${kind}`}>
      <div className="catalog-container">
        <Link className="consultation-v2-intake__back" href="/consultation">
          <SystemIcon name="arrowLeft" size="sm" />
          Все консультации
        </Link>

        <div className="consultation-v2-intake__layout">
          <aside className="consultation-v2-intake__intro">
            <h1>{title}</h1>
            <p>{description}</p>

            <ul className="consultation-v2-benefits">
              {benefits.map((benefit) => (
                <li key={benefit.title}>
                  <span aria-hidden="true">
                    <SystemIcon name={benefit.icon} size="md" />
                  </span>
                  <div>
                    <strong>{benefit.title}</strong>
                    <small>{benefit.description}</small>
                  </div>
                </li>
              ))}
            </ul>

            <section aria-labelledby="consultation-steps-title" className="consultation-v2-steps">
              <h2 id="consultation-steps-title">Как всё проходит</h2>
              <ol>
                {steps.map((step, index) => (
                  <li key={step.title}>
                    <span>{index + 1}</span>
                    <div>
                      <strong>{step.title}</strong>
                      <p>{step.description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </aside>

          <ConsultationRequestForm
            consentVersion={consentVersion}
            enabled={enabled}
            kind={kind}
            operatorName={operatorName}
          />
        </div>
      </div>
    </main>
  );
}
