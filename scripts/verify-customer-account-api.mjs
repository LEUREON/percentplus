import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";

import pg from "../packages/database/node_modules/pg/esm/index.mjs";

const baseUrl = process.env.CUSTOMER_API_BASE_URL ?? "http://127.0.0.1:4000/api/v1";
const origin = process.env.PUBLIC_SITE_ORIGIN ?? "http://127.0.0.1:3000";
const testEmail = "customer-account-verification@example.test";
const firstPassword = "verification-old-password";
const secondPassword = "verification-new-password";
const results = {};
const cookies = new Map();

function parseEnvironment(source) {
  return Object.fromEntries(
    source
      .split(/\r?\n/)
      .filter((line) => line.length > 0 && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const separator = line.indexOf("=");
        const key = line.slice(0, separator);
        const raw = line.slice(separator + 1);
        const value =
          (raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))
            ? raw.slice(1, -1)
            : raw;
        return [key, value];
      })
  );
}

const environment = {
  ...parseEnvironment(await readFile(resolve(process.cwd(), ".env"), "utf8")),
  ...process.env
};
const adminDatabaseUrl = `postgresql://${encodeURIComponent(environment.POSTGRES_USER)}:${encodeURIComponent(environment.POSTGRES_PASSWORD)}@127.0.0.1:${environment.POSTGRES_PORT}/${encodeURIComponent(environment.POSTGRES_DB)}`;
const database = new pg.Client({ connectionString: adminDatabaseUrl });

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

function verificationAvatar() {
  const width = 128;
  const height = 128;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const pixels = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    for (let x = 0; x < width; x += 1) {
      const offset = row + 1 + x * 4;
      pixels[offset] = 20;
      pixels[offset + 1] = 145;
      pixels[offset + 2] = 54;
      pixels[offset + 3] = 255;
    }
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

function storeCookies(response) {
  for (const header of response.headers.getSetCookie()) {
    const pair = header.split(";", 1)[0];
    const separator = pair.indexOf("=");
    cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
  }
}

async function request(path, options = {}) {
  const headers = new Headers(options.headers);
  if (cookies.size > 0) {
    headers.set("cookie", [...cookies].map(([name, value]) => `${name}=${value}`).join("; "));
  }
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  storeCookies(response);
  const text = await response.text();
  return { body: text.length === 0 ? undefined : JSON.parse(text), response };
}

function csrfHeaders() {
  return {
    "content-type": "application/json",
    origin,
    "x-csrf-token": cookies.get("bank_scanner_customer_csrf")
  };
}

function assertStatus(name, actual, expected) {
  results[name] = actual;
  if (actual !== expected) {
    throw new Error(`${name}: expected HTTP ${expected}, received ${actual}`);
  }
}

async function cleanup() {
  await database.query("delete from identity.customer_account where lower(email) = lower($1)", [
    testEmail
  ]);
}

await database.connect();
try {
  await cleanup();

  const registration = await request("/auth/register", {
    body: JSON.stringify({
      displayName: "Проверка аккаунта",
      email: testEmail,
      password: firstPassword
    }),
    headers: { "content-type": "application/json", origin },
    method: "POST"
  });
  assertStatus("register", registration.response.status, 201);

  const profile = await request("/auth/profile", {
    body: JSON.stringify({ displayName: "Проверка профиля", email: testEmail }),
    headers: csrfHeaders(),
    method: "PATCH"
  });
  assertStatus("profile", profile.response.status, 200);

  const avatar = verificationAvatar();
  const upload = await request("/auth/avatar", {
    body: JSON.stringify({
      dataBase64: avatar.toString("base64"),
      fileName: "verification-avatar.png",
      mimeType: "image/png"
    }),
    headers: csrfHeaders(),
    method: "POST"
  });
  assertStatus("avatarUpload", upload.response.status, 201);

  const media = await fetch(`${baseUrl}${upload.body.avatarUrl}`);
  assertStatus("avatarRead", media.status, 200);
  if (media.headers.get("content-type") !== "image/png") {
    throw new Error("avatarRead: expected image/png content type");
  }

  const avatarDelete = await request("/auth/avatar", {
    headers: {
      origin,
      "x-csrf-token": cookies.get("bank_scanner_customer_csrf")
    },
    method: "DELETE"
  });
  assertStatus("avatarDelete", avatarDelete.response.status, 200);
  if (avatarDelete.body.avatarUrl !== null) {
    throw new Error("avatarDelete: avatarUrl must be null");
  }

  const password = await request("/auth/password", {
    body: JSON.stringify({ currentPassword: firstPassword, newPassword: secondPassword }),
    headers: csrfHeaders(),
    method: "POST"
  });
  assertStatus("password", password.response.status, 204);

  const oldLogin = await request("/auth/login", {
    body: JSON.stringify({ email: testEmail, password: firstPassword }),
    headers: { "content-type": "application/json", origin },
    method: "POST"
  });
  assertStatus("oldPasswordRejected", oldLogin.response.status, 401);

  const newLogin = await request("/auth/login", {
    body: JSON.stringify({ email: testEmail, password: secondPassword }),
    headers: { "content-type": "application/json", origin },
    method: "POST"
  });
  assertStatus("newPasswordAccepted", newLogin.response.status, 200);

  console.log(JSON.stringify(results, null, 2));
} finally {
  await cleanup();
  await database.end();
}
