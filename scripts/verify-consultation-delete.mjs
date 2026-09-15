import fs from "node:fs";
import { resolve } from "node:path";
import crypto from "node:crypto";

const origin = "http://127.0.0.1:4000";
const crmOrigin = "http://127.0.0.1:3001";
const publicOrigin = "http://127.0.0.1:3000";

let cookieString = "";

async function request(path, init = {}) {
  const url = `${origin}/api/v1${path}`;
  const headers = new Headers(init.headers);
  if (cookieString.length > 0) headers.set("cookie", cookieString);
  const response = await fetch(url, { ...init, headers });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie !== null) {
    const session = setCookie.split(";").find((part) => part.trim().startsWith("session="));
    if (session) cookieString = session.trim();
  }
  const contentType = response.headers.get("content-type");
  const body = contentType?.includes("application/json") ? await response.json() : await response.text();
  return { body, response };
}

const credentials = JSON.parse(fs.readFileSync(resolve(process.cwd(), ".local/admin-credentials.json"), "utf8"));

const login = await request("/crm/auth/login", {
  body: JSON.stringify({ email: credentials.email, password: credentials.password }),
  headers: { "content-type": "application/json", origin: crmOrigin },
  method: "POST"
});
console.log("Login:", login.response.status, login.body);
