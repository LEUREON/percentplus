/** CRM links use existing public IDs; no database migration or public access is needed. */
export function productCardUrl(href: string, publicId: string | null): URL {
  const url = new URL(href);
  if (publicId) url.searchParams.set("card", publicId);
  else url.searchParams.delete("card");
  url.hash = "products";
  return url;
}

export function isProductCardId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
