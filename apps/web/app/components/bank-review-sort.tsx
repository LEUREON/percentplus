"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { BankReviewSort } from "@bank-scanner/contracts/reviews";
import { SiteSelect } from "./site-select";
import styles from "./bank-review-list.module.css";

const options = [
  { value: "newest", label: "Сначала новые" },
  { value: "positive", label: "Положительные" },
  { value: "negative", label: "Негативные" },
  { value: "most_rated", label: "Самые оценённые" }
];

export function BankReviewSortSelect({ sort }: { sort: BankReviewSort }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  return (
    <div className={styles.sortBar} aria-busy={pending}>
      <SiteSelect
        align="end"
        ariaLabel="Сортировка отзывов"
        className={styles.sortSelect ?? ""}
        value={sort}
        disabled={pending}
        options={options}
        onValueChange={(value) => {
          const query = new URLSearchParams(params.toString());
          query.set("sort", value);
          query.delete("p");
          startTransition(() => router.push(`${pathname}?${query}#reviews`, { scroll: false }));
        }}
      />
    </div>
  );
}
