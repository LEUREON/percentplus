export function getPublicSiteOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (
    configured &&
    configured !== "http://127.0.0.1:3000" &&
    configured !== "http://localhost:3000"
  ) {
    return configured;
  }

  if (typeof window !== "undefined" && window.location) {
    const { hostname, protocol, port } = window.location;

    // Production / hosted subdomains: crm.procentplus.ru -> https://procentplus.ru
    if (hostname.startsWith("crm.")) {
      const siteHostname = hostname.slice(4);
      return `${protocol}//${siteHostname}${port ? `:${port}` : ""}`;
    }

    // Local dev: map CRM port (3001) to Web site port (3000)
    if (port === "3001") {
      return `${protocol}//${hostname}:3000`;
    }

    if (port) {
      return `${protocol}//${hostname}:3000`;
    }

    return `${protocol}//${hostname}`;
  }

  return configured ?? "http://127.0.0.1:3000";
}
