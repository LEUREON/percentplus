"use client";

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { PublicSiteSettings } from "@bank-scanner/contracts/site-settings";

const SiteSettingsContext = createContext<PublicSiteSettings | null>(null);

export function SiteSettingsProvider({
  children,
  settings
}: {
  children: ReactNode;
  settings: PublicSiteSettings;
}) {
  return (
    <SiteSettingsContext.Provider value={settings}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export function useSiteSettings(): PublicSiteSettings {
  const settings = useContext(SiteSettingsContext);
  if (!settings) throw new Error("Missing SiteSettingsProvider");
  return settings;
}
