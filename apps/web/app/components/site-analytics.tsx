"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import type { SiteAnalyticsSettings } from "@bank-scanner/contracts/site-settings";
import { isAnalyticsPage } from "../../lib/cookie-consent";
import { useCookiePreferences } from "./cookie-preferences";

type Metrika = ((...args: unknown[]) => void) & { a?: unknown[][]; l?: number };

export function SiteAnalytics({ settings }: { settings: SiteAnalyticsSettings }) {
  const { analytics } = useCookiePreferences();
  const pathname = usePathname();
  const id = /^[1-9][0-9]{0,19}$/.test(settings.yandexMetrikaId) ? settings.yandexMetrikaId : "";
  const gaId = /^(G|GTM)-[A-Z0-9]{4,24}$/.test(settings.googleAnalyticsId) ? settings.googleAnalyticsId : "";

  useEffect(() => {
    if (!analytics || !settings.enabled || !gaId || !isAnalyticsPage(pathname)) return;
    const target = window as Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
    const isGTM = gaId.startsWith("GTM-");

    if (isGTM) {
      target.dataLayer = target.dataLayer || [];
      const hasGTM = target.dataLayer.some((item: any) => item?.event === "gtm.js");
      if (!hasGTM) {
        target.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
        const script = document.createElement("script");
        script.src = `https://www.googletagmanager.com/gtm.js?id=${gaId}`;
        script.async = true;
        document.head.append(script);
      } else {
        target.dataLayer.push({ event: "page_view", page_path: pathname });
      }
    } else {
      let script = document.querySelector(`script[src="https://www.googletagmanager.com/gtag/js?id=${gaId}"]`) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement("script");
        script.src = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
        script.async = true;
        document.head.append(script);
      }
      
      if (!target.dataLayer) {
        target.dataLayer = [];
        target.gtag = function gtag() { target.dataLayer?.push(arguments); };
        target.gtag("js", new Date());
        target.gtag("config", gaId, {
          page_path: pathname,
          anonymize_ip: settings.maskIp ?? true
        });
      } else {
        target.gtag?.("event", "page_view", { page_path: pathname });
      }
    }
  }, [analytics, settings.enabled, gaId, pathname, settings.maskIp]);

  useEffect(() => {
    if (!analytics || !settings.enabled || !id || !isAnalyticsPage(pathname)) return;
    const target = window as Window & { ym?: Metrika };
    const script = document.createElement("script");
    let active = true;
    let initialized = false;
    if (!target.ym) {
      const queue: Metrika = (...args) => {
        (queue.a ??= []).push(args);
      };
      queue.l = Date.now();
      target.ym = queue;
    }
    script.src = "https://mc.yandex.ru/metrika/tag.js";
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.onload = () => {
      if (!active) return;
      // No query, fragment, form capture or automatic link/click tracking.
      const url = location.origin + pathname;
      target.ym?.(id, "init", {
        defer: true,
        clickmap: false,
        trackLinks: false,
        accurateTrackBounce: false,
        webvisor: false,
        url,
        referrer: ""
      });
      initialized = true;
      target.ym?.(id, "hit", url, { referer: "", title: document.title });
    };
    document.head.append(script);
    return () => {
      active = false;
      script.onload = null;
      script.remove();
      if (initialized) target.ym?.(id, "destruct");
    };
  }, [analytics, settings.enabled, id, pathname]);

  // Only Yandex is approved for this launch. Legacy GA/custom pixels stay inactive.
  // No noscript pixel: disabled JavaScript must not bypass the visitor's choice.
  return null;
}
