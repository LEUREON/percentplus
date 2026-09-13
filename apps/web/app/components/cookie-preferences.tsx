"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode
} from "react";
import {
  COOKIE_CHOICE_KEY,
  COOKIE_CHOICE_TTL,
  COOKIE_POLICY_VERSION,
  parseCookieChoice,
  type CookieChoice
} from "../../lib/cookie-consent";

const CookieContext = createContext({
  analytics: false,
  advertising: false,
  openPreferences: () => {}
});
const CHOICE_EVENT = "percentplus-cookie-choice";
function readChoice() {
  try {
    return localStorage.getItem(COOKIE_CHOICE_KEY);
  } catch {
    return null;
  }
}
function subscribeChoice(notify: () => void) {
  window.addEventListener(CHOICE_EVENT, notify);
  const sync = (event: StorageEvent) => {
    if (event.key === COOKIE_CHOICE_KEY || event.key === null) window.location.reload();
  };
  window.addEventListener("storage", sync);
  return () => {
    window.removeEventListener(CHOICE_EVENT, notify);
    window.removeEventListener("storage", sync);
  };
}
const subscribeHydration = () => () => {};
export function useCookiePreferences() {
  return useContext(CookieContext);
}
export function CookieSettingsButton({ children = "Настройки cookies" }: { children?: ReactNode }) {
  const { openPreferences } = useCookiePreferences();
  return (
    <button className="cookie-settings-link" onClick={openPreferences} type="button">
      {children}
    </button>
  );
}

export function CookiePreferencesProvider({ children }: { children: ReactNode }) {
  const rawChoice = useSyncExternalStore(subscribeChoice, readChoice, () => null);
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false
  );
  const savedChoice = useMemo(() => parseCookieChoice(rawChoice), [rawChoice]);
  const [temporaryChoice, setTemporaryChoice] = useState<CookieChoice | null>(null);
  const choice = temporaryChoice ?? savedChoice;
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [advertising, setAdvertising] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!choice) return;
    const timer = window.setInterval(() => {
      if (Date.now() >= choice.savedAt + COOKIE_CHOICE_TTL) window.location.reload();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [choice]);

  const openPreferences = () => {
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setAnalytics(choice?.analytics ?? false);
    setAdvertising(choice?.advertising ?? false);
    setExpanded(true);
    setVisible(true);
    requestAnimationFrame(() => heading.current?.focus());
  };
  const save = (allowAnalytics: boolean, allowAdvertising: boolean) => {
    const next: CookieChoice = {
      version: COOKIE_POLICY_VERSION,
      analytics: allowAnalytics,
      advertising: allowAdvertising,
      savedAt: Date.now()
    };
    let persisted = true;
    try {
      localStorage.setItem(COOKIE_CHOICE_KEY, JSON.stringify(next));
    } catch {
      persisted = false;
    }
    const revoked =
      (choice?.analytics && !allowAnalytics) || (choice?.advertising && !allowAdvertising);
    setTemporaryChoice(persisted ? null : next);
    window.dispatchEvent(new Event(CHOICE_EVENT));
    setStorageError(!persisted);
    setVisible(false);
    previousFocus.current?.focus();
    if (revoked) window.location.reload();
  };

  return (
    <CookieContext.Provider
      value={{
        analytics: choice?.analytics ?? false,
        advertising: choice?.advertising ?? false,
        openPreferences
      }}
    >
      {children}
      {storageError && (
        <p className="cookie-storage-notice" role="status">
          Браузер не сохранил выбор cookies. Он действует только до перезагрузки страницы.
        </p>
      )}
      {hydrated && (visible || choice === null) && (
        <section className="cookie-panel" aria-labelledby="cookie-heading">
          <div className="cookie-panel__intro">
            <div>
              <h2 id="cookie-heading" ref={heading} tabIndex={-1}>
                Cookies — по вашему выбору
              </h2>
              <p>
                Необходимые технологии обеспечивают вход, безопасность и избранное. Аналитику
                Яндекса и внешнюю рекламу включим только с вашего разрешения.
              </p>
              <p className="cookie-panel__links">
                <Link href="/cookies">О cookies</Link>
                <Link href="/privacy">Политика конфиденциальности</Link>
              </p>
            </div>
            {choice && (
              <button
                type="button"
                className="cookie-panel__close"
                aria-label="Закрыть настройки cookies"
                onClick={() => {
                  setVisible(false);
                  previousFocus.current?.focus();
                }}
              >
                ×
              </button>
            )}
          </div>
          {expanded && (
            <div className="cookie-panel__options">
              <div>
                <span>
                  <strong>Необходимые</strong>
                  <small>Вход, защита запросов, сохранение вашего выбора.</small>
                </span>
                <b>Всегда включены</b>
              </div>
              <label>
                <span>
                  <strong>Аналитика</strong>
                  <small>Посещаемость общедоступных страниц — Яндекс Метрика.</small>
                </span>
                <input
                  type="checkbox"
                  checked={analytics}
                  onChange={(event) => setAnalytics(event.target.checked)}
                />
              </label>
              <label>
                <span>
                  <strong>Реклама</strong>
                  <small>Внешние баннеры, рекламный код и измерение показов.</small>
                </span>
                <input
                  type="checkbox"
                  checked={advertising}
                  onChange={(event) => setAdvertising(event.target.checked)}
                />
              </label>
            </div>
          )}
          <div className="cookie-panel__actions">
            <button className="cookie-panel__accept" type="button" onClick={() => save(true, true)}>
              Принять все
            </button>
            <div className="cookie-panel__secondary">
              <button type="button" onClick={() => save(false, false)}>
                Только необходимые
              </button>
              {expanded ? (
                <button type="button" onClick={() => save(analytics, advertising)}>
                  Сохранить выбор
                </button>
              ) : (
                <button type="button" onClick={() => setExpanded(true)}>
                  Настроить
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </CookieContext.Provider>
  );
}
