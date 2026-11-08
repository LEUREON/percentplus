const CATALOG_PATH = "/ru/person/contributions/deposits";
const PUBLIC_HOSTS = new Set([
  "sberbank.ru",
  "www.sberbank.ru",
  "sberbank.com",
  "www.sberbank.com",
  "digital.sber.ru"
]);

export const SBER_CATALOG_URL = `https://digital.sber.ru${CATALOG_PATH}`;
export const SBER_SAVINGS_ACCOUNT_URL = `${SBER_CATALOG_URL}/nakopi`;
export const SBER_CARD_PURCHASE_FAQ = "Какие покупки не учитываются при анализе активности?";

export function isSberPublicUrl(url: URL): boolean {
  return (
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    PUBLIC_HOSTS.has(url.hostname)
  );
}

export function isSberCatalogPage(url: URL): boolean {
  return isSberPublicUrl(url) && url.pathname.replace(/\/$/, "") === CATALOG_PATH;
}

export function isSberSavingsAccountPage(url: URL): boolean {
  return isSberPublicUrl(url) && url.pathname.replace(/\/$/, "") === `${CATALOG_PATH}/nakopi`;
}

export function isSberDepositPath(path: string): boolean {
  return (
    path === CATALOG_PATH ||
    path.startsWith(`${CATALOG_PATH}/`) ||
    /^\/ru\/person\/premium\/(?:premium_ns|vklad)\/?$/.test(path)
  );
}

export function isSberProductLink(url: URL): boolean {
  if (!isSberPublicUrl(url) || !isSberDepositPath(url.pathname) || isSberCatalogPage(url))
    return false;
  const slug = url.pathname.replace(/\/$/, "").split("/").at(-1) ?? "";
  return (
    !/^(?:schet-v-|vklad-v-|vklady-(?:v-|vo-|s-|online|dolg|kratk)|vklad-(?:na-|ot-|s-|\d)|kalkulyator_|akciya_|srochnyy-vklad$|tec$|schet-tipa-)/i.test(
      slug
    ) && !url.searchParams.has("popup")
  );
}

export function isSberPublicBrowserPage(url: URL): boolean {
  return isSberCatalogPage(url) || isSberProductLink(url) || isSberCardPurchaseFaq(url);
}

export function isSberCardPurchaseFaq(url: URL): boolean {
  return (
    isSberPublicUrl(url) &&
    url.pathname === "/ru/person/help/debet_cards_faq/7882" &&
    url.searchParams.get("question") === "59092"
  );
}
