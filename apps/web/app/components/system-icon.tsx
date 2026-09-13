import type { CSSProperties } from "react";

const ICON_PATHS = {
  arrowLeft: (
    <>
      <path d="M16 10H4M9 5l-5 5 5 5" />
    </>
  ),
  bank: (
    <>
      <path d="m3 7 7-4 7 4M4.5 8.5h11M5.5 8.5v6M9 8.5v6M12.5 8.5v6M3.5 16.5h13" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4.5" width="14" height="12" rx="2" />
      <path d="M6 2.8v3.4M14 2.8v3.4M3 8h14M6.5 11h2M11.5 11h2" />
    </>
  ),
  chart: (
    <>
      <path d="M3 16.5h14M5 14V9m5 5V5m5 9v-7" />
    </>
  ),
  cashOut: (
    <>
      <path d="M3 10h11M10.5 6.5 14 10l-3.5 3.5M16.5 4v12" />
    </>
  ),
  check: (
    <>
      <path d="m4 10.5 3.5 3.5L16 6" />
    </>
  ),
  checkCircle: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="m6.5 10.2 2.2 2.2 4.8-5" />
    </>
  ),
  chevronDown: (
    <>
      <path d="m4.5 7.5 5.5 5 5.5-5" />
    </>
  ),
  chevronRight: (
    <>
      <path d="m7 4.5 5.5 5.5L7 15.5" />
    </>
  ),
  close: (
    <>
      <path d="m5 5 10 10M15 5 5 15" />
    </>
  ),
  document: (
    <>
      <path d="M5 2.8h6l4 4v10.4H5Z" />
      <path d="M11 2.8v4h4M7.5 10h5M7.5 13h5" />
    </>
  ),
  externalLink: (
    <>
      <path d="M11 4h5v5M16 4l-7 7" />
      <path d="M9 5H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-4" />
    </>
  ),
  filter: (
    <>
      <path d="M3 4.5h14l-5.5 6v4.5l-3 1.5v-6Z" />
    </>
  ),
  heart: (
    <>
      <path d="M10 16.5S3.5 12.7 3.5 8.2c0-2.2 1.5-3.8 3.6-3.8 1.3 0 2.3.6 2.9 1.7.6-1.1 1.6-1.7 2.9-1.7 2.1 0 3.6 1.6 3.6 3.8 0 4.5-6.5 8.3-6.5 8.3Z" />
    </>
  ),
  info: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 9v4M10 6.5v.1" />
    </>
  ),
  menu: (
    <>
      <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
    </>
  ),
  minus: (
    <>
      <path d="M4 10h12" />
    </>
  ),
  plus: (
    <>
      <path d="M10 4v12M4 10h12" />
    </>
  ),
  refresh: (
    <>
      <path d="M15.3 7A6 6 0 1 0 16 12" />
      <path d="M15.5 3.5V7h-3.5" />
    </>
  ),
  search: (
    <>
      <circle cx="8.7" cy="8.7" r="5.2" />
      <path d="m12.6 12.6 4 4" />
    </>
  ),
  share: (
    <>
      <circle cx="15.5" cy="4.5" r="2" />
      <circle cx="4.5" cy="10" r="2" />
      <circle cx="15.5" cy="15.5" r="2" />
      <path d="m6.3 9 7.4-3.6M6.3 11l7.4 3.6" />
    </>
  ),
  sliders: (
    <>
      <path d="M3 5h3m4 0h7M3 10h8m4 0h2M3 15h2m4 0h8" />
      <circle cx="8" cy="5" r="2" />
      <circle cx="13" cy="10" r="2" />
      <circle cx="7" cy="15" r="2" />
    </>
  ),
  settings: (
    <>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M10 2.8v2M10 15.2v2M2.8 10h2M15.2 10h2M4.9 4.9l1.4 1.4m7.4 7.4 1.4 1.4M15.1 4.9l-1.4 1.4m-7.4 7.4-1.4 1.4" />
    </>
  ),
  spark: (
    <>
      <path d="m10 2 1.4 4.6L16 8l-4.6 1.4L10 14l-1.4-4.6L4 8l4.6-1.4ZM16 13l.6 1.9 1.9.6-1.9.6L16 18l-.6-1.9-1.9-.6 1.9-.6Z" />
    </>
  ),
  star: (
    <>
      <path d="m10 2.9 2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7Z" />
    </>
  ),
  support: (
    <>
      <path d="M4 11V9a6 6 0 0 1 12 0v2" />
      <path d="M4 10.5H3.5A1.5 1.5 0 0 0 2 12v1.5A1.5 1.5 0 0 0 3.5 15H5v-4.5ZM16 10.5h.5A1.5 1.5 0 0 1 18 12v1.5a1.5 1.5 0 0 1-1.5 1.5H15v-4.5ZM15.5 15c-.5 1.2-1.7 1.8-3.5 1.8" />
      <circle cx="10.8" cy="16.8" r=".7" fill="currentColor" stroke="none" />
    </>
  ),
  user: (
    <>
      <circle cx="10" cy="7" r="3" />
      <path d="M4.5 16.5c.7-3 2.6-4.5 5.5-4.5s4.8 1.5 5.5 4.5" />
    </>
  ),
  wallet: (
    <>
      <path d="M3 5.5h11.8a2 2 0 0 1 2 2v8H5a2 2 0 0 1-2-2Z" />
      <path d="M3.5 6 13 3.5v2M12.5 10h4.3v3h-4.3a1.5 1.5 0 0 1 0-3Z" />
    </>
  ),
  warning: (
    <>
      <path d="M10 2.8 18 17H2Z" />
      <path d="M10 7v4.5M10 14v.1" />
    </>
  )
} as const;

export type SystemIconName = keyof typeof ICON_PATHS;

const ICON_SIZES = { xs: 16, sm: 20, md: 24, lg: 32 } as const;

export function SystemIcon({
  className = "",
  label,
  name,
  size = "sm",
  tone = "current"
}: {
  className?: string;
  label?: string;
  name: SystemIconName;
  size?: keyof typeof ICON_SIZES | number;
  tone?: "accent" | "current" | "disabled" | "error" | "success";
}) {
  const resolvedSize = typeof size === "number" ? size : ICON_SIZES[size];
  const style = {
    "--icon-stroke-width":
      resolvedSize >= ICON_SIZES.md ? "var(--icon-stroke-strong)" : "var(--icon-stroke-regular)"
  } as CSSProperties;

  return (
    <svg
      aria-hidden={label === undefined ? "true" : undefined}
      aria-label={label}
      className={`system-icon ${className}`.trim()}
      data-tone={tone}
      focusable="false"
      height={resolvedSize}
      role={label === undefined ? undefined : "img"}
      style={style}
      viewBox="0 0 20 20"
      width={resolvedSize}
    >
      {ICON_PATHS[name]}
    </svg>
  );
}
