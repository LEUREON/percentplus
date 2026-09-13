export const CUSTOMER_SESSION_COOKIE = "bank_scanner_customer_session";
export const CUSTOMER_CSRF_COOKIE = "bank_scanner_customer_csrf";

function secureAttribute(secure: boolean): string {
  return secure ? "; Secure" : "";
}

export function customerSessionCookie(
  token: string,
  maxAgeSeconds: number,
  secure: boolean
): string {
  return `${CUSTOMER_SESSION_COOKIE}=${token}; Path=/api/v1; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secureAttribute(secure)}`;
}

export function customerCsrfCookie(token: string, maxAgeSeconds: number, secure: boolean): string {
  return `${CUSTOMER_CSRF_COOKIE}=${token}; Path=/; SameSite=Strict; Max-Age=${maxAgeSeconds}${secureAttribute(secure)}`;
}

export function expiredCustomerCookies(secure: boolean): string[] {
  return [customerSessionCookie("", 0, secure), customerCsrfCookie("", 0, secure)];
}
