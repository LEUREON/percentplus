import type { ReactNode } from "react";

export type DepositInfoIconName =
  | "bank"
  | "calendar"
  | "check"
  | "condition"
  | "document"
  | "globe"
  | "interest"
  | "minus"
  | "plus"
  | "rate"
  | "renewal"
  | "scale"
  | "shield"
  | "user"
  | "wallet";

export function DepositInfoIcon({ name }: { name: DepositInfoIconName }) {
  const paths: Record<DepositInfoIconName, ReactNode> = {
    bank: (
      <>
        <path d="M4 9h16M6 9v8m4-8v8m4-8v8m4-8v8M4 19h16M12 4l8 4H4l8-4Z" />
      </>
    ),
    calendar: (
      <>
        <path d="M7 3v3m10-3v3M4.5 9h15M6 5h12a2 2 0 0 1 2 2v12H4V7a2 2 0 0 1 2-2Z" />
        <path d="M8 13h2m4 0h2m-8 3h2m4 0h2" />
      </>
    ),
    check: <path d="m6 12 4 4 8-9" />,
    condition: (
      <>
        <path d="M12 7v6" />
        <path d="M12 17.5h.01" />
      </>
    ),
    document: (
      <>
        <path d="M7 3h7l3 3v15H7V3Z" />
        <path d="M14 3v4h4M10 11h4m-4 4h4" />
      </>
    ),
    globe: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3.5 12h17M12 3c2.5 2.5 3.8 5.5 3.8 9S14.5 18.5 12 21c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3Z" />
      </>
    ),
    interest: (
      <>
        <path d="m7 17 10-10" />
        <circle cx="7.5" cy="7.5" r="2.5" />
        <circle cx="16.5" cy="16.5" r="2.5" />
      </>
    ),
    minus: (
      <>
        <rect x="4" y="6" width="16" height="12" rx="2" />
        <path d="M8 12h8" />
      </>
    ),
    plus: (
      <>
        <rect x="4" y="6" width="16" height="12" rx="2" />
        <path d="M12 9v6m-3-3h6" />
      </>
    ),
    rate: (
      <>
        <path d="M5 19 19 5" />
        <circle cx="7" cy="7" r="3" />
        <circle cx="17" cy="17" r="3" />
      </>
    ),
    renewal: (
      <>
        <path d="M19 8a7 7 0 0 0-12-2L4 9" />
        <path d="M4 5v4h4M5 16a7 7 0 0 0 12 2l3-3" />
        <path d="M20 19v-4h-4" />
      </>
    ),
    scale: (
      <>
        <path d="M12 4v16M7 7h10M5 8l-3 6h6L5 8Zm10 0-3 6h6l-3-6Z" />
        <path d="M8 20h8" />
      </>
    ),
    shield: <path d="M12 3 5 6v5c0 4.5 2.8 8 7 10 4.2-2 7-5.5 7-10V6l-7-3Zm-3 9 2 2 4-5" />,
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M5 20a7 7 0 0 1 14 0" />
      </>
    ),
    wallet: (
      <>
        <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18a2 2 0 0 1 2 2v11H6.5A2.5 2.5 0 0 1 4 15.5v-8Z" />
        <path d="M4 9h14M15 12h5v4h-5a2 2 0 0 1 0-4Z" />
      </>
    )
  };

  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7">
        {paths[name]}
      </g>
    </svg>
  );
}
