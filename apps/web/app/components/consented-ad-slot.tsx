"use client";

import type { SiteAdPlacement } from "@bank-scanner/contracts/site-settings";
import { CookieSettingsButton, useCookiePreferences } from "./cookie-preferences";

export function ConsentedAdSlot({
  placement,
  disclosureLabel
}: {
  placement: SiteAdPlacement;
  disclosureLabel: string;
}) {
  const { advertising } = useCookiePreferences();
  const placementId = placement.id;
  const settings = { advertising: { disclosureLabel } };
  const hasExternalContent = placement.renderMode === "embed" || placement.imageUrl.length > 0;
  if (hasExternalContent && !advertising) {
    return (
      <aside
        aria-label={placement.label || disclosureLabel}
        className={`configured-ad configured-ad--${placementId}`}
      >
        <div className="configured-ad__consent">
          <span>
            <small>{placement.label || disclosureLabel}</small>
            <strong>{placement.title || "Рекламный блок"}</strong>
            <span>Внешняя реклама отключена вашим выбором cookies.</span>
          </span>
          <CookieSettingsButton>Настроить cookies</CookieSettingsButton>
        </div>
      </aside>
    );
  }
  if (placement.renderMode === "embed") {
    return (
      <aside
        aria-label={placement.label || settings.advertising.disclosureLabel}
        className={`configured-ad configured-ad--embed configured-ad--${placementId}`}
      >
        <small className="configured-ad__disclosure">
          {placement.label || settings.advertising.disclosureLabel}
        </small>
        <iframe
          loading="lazy"
          sandbox="allow-forms allow-popups allow-popups-to-escape-sandbox allow-scripts"
          srcDoc={`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;min-height:100%;font-family:Arial,sans-serif}img{max-width:100%}</style></head><body>${placement.embedCode}</body></html>`}
          title={placement.label || settings.advertising.disclosureLabel}
        />
      </aside>
    );
  }

  const content = (
    <>
      {placement.imageUrl.length === 0 ? null : (
        // Advertising images can be served by an administrator-approved HTTPS host.
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" className="configured-ad__image" src={placement.imageUrl} />
      )}
      <span className="configured-ad__copy">
        <small>{placement.label || settings.advertising.disclosureLabel}</small>
        <strong>{placement.title}</strong>
        {placement.description.length === 0 ? null : <span>{placement.description}</span>}
      </span>
      {placement.targetUrl.length === 0 ? null : <b>Подробнее</b>}
    </>
  );

  return (
    <aside
      aria-label={placement.label || settings.advertising.disclosureLabel}
      className={`configured-ad configured-ad--${placementId}`}
    >
      {placement.targetUrl.length === 0 ? (
        <div>{content}</div>
      ) : (
        <a href={placement.targetUrl} rel="nofollow sponsored noreferrer" target="_blank">
          {content}
        </a>
      )}
    </aside>
  );
}
