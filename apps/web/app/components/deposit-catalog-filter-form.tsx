"use client";

import type { FormEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";

const managedFilterKeys = [
  "amount",
  "autoRenewal",
  "bank",
  "capitalization",
  "currency",
  "earlyTerminationRule",
  "interestPaymentFrequency",
  "nonResident",
  "openingChannel",
  "partialWithdrawal",
  "productType",
  "rateFrom",
  "rateTo",
  "replenishment",
  "termDays",
  "termFromDays",
  "termToDays"
] as const;

export function DepositCatalogFilterForm({
  children,
  className,
  id
}: {
  children: ReactNode;
  className: string;
  id: string;
}) {
  const router = useRouter();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const params = new URLSearchParams(window.location.search);
    params.delete("cursor");
    managedFilterKeys.forEach((key) => params.delete(key));

    for (const [key, value] of new FormData(event.currentTarget).entries()) {
      if (typeof value === "string" && value.length > 0) params.append(key, value);
    }

    const query = params.toString();
    router.replace(`/deposits${query.length > 0 ? `?${query}` : ""}#catalog`, {
      scroll: false
    });
  }

  return (
    <form aria-label="Фильтры каталога" className={className} id={id} onSubmit={handleSubmit}>
      {children}
    </form>
  );
}
