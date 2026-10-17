"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, type ComponentProps } from "react";
import { clearDepositModalParameters } from "../../lib/deposit-filter-navigation";
import {
  readDepositNavigation,
  commitDepositNavigation,
  mergeDepositNavigation
} from "../../lib/deposit-navigation-state";

export function DepositCatalogLink({
  href,
  baseQuery,
  replaceKeys,
  children,
  scroll,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "onClick"> & {
  href: string;
  baseQuery?: string;
  replaceKeys?: string[];
}) {
  const router = useRouter();
  return (
    <Link
      {...props}
      href={href}
      {...(scroll === undefined ? {} : { scroll })}
      onClick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          event.defaultPrevented ||
          (props.target && props.target !== "_self")
        )
          return;
        event.preventDefault();
        const target = new URL(href, window.location.href);
        const params = clearDepositModalParameters(
          baseQuery === undefined
            ? new URLSearchParams(target.search)
            : mergeDepositNavigation(baseQuery, target.search, readDepositNavigation(), replaceKeys)
        );
        commitDepositNavigation(params);
        const query = params.toString();
        startTransition(() =>
          router.push(`${target.pathname}${query ? `?${query}` : ""}${target.hash}`, {
            scroll: scroll ?? true
          })
        );
      }}
    >
      {children}
    </Link>
  );
}
