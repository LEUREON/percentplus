import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = process.env.CRM_API_BASE_URL ?? "http://127.0.0.1:4000/api/v1";
const crmOrigin = process.env.CRM_ORIGIN ?? "http://127.0.0.1:3001";
const publicOrigin = process.env.PUBLIC_SITE_ORIGIN ?? "http://127.0.0.1:3000";
const credentialsPath = resolve(process.cwd(), ".local/admin-credentials.json");
const storedCredentials = JSON.parse(await readFile(credentialsPath, "utf8"));
const credentials = {
  email: process.env.CRM_ADMIN_EMAIL ?? storedCredentials.email,
  password: process.env.CRM_ADMIN_PASSWORD ?? storedCredentials.password
};
const results = {};
let cookie = "";
let csrfToken = "";

async function request(path, options = {}) {
  const headers = new Headers(options.headers);
  if (cookie.length > 0 && path.startsWith("/crm/")) {
    headers.set("cookie", cookie);
  }
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie !== null) {
    cookie = setCookie.split(";", 1)[0];
  }
  const text = await response.text();
  return { body: text.length === 0 ? undefined : JSON.parse(text), response };
}

function assertStatus(name, actual, expected) {
  results[name] = actual;
  if (actual !== expected) {
    throw new Error(`${name}: expected HTTP ${expected}, received ${actual}`);
  }
}

const suffix = Date.now().toString(36);
const digits = String(Date.now() % 10_000_000_000).padStart(10, "0");
const syntheticContact = {
  email: `consultation-${suffix}@example.invalid`,
  name: `Синтетический клиент ${suffix}`,
  phone: `+7${digits}`
};
const idempotencyKey = `consultation-verification-${suffix}`;
const publicPayload = {
  comment: "Синтетическая проверка модуля консультаций",
  consents: {
    consultationContact: true,
    documentVersion: "synthetic-2026-07",
    marketing: false,
    personalDataProcessing: true
  },
  currencyCode: "RUB",
  desiredAmount: "250000.00",
  desiredTermDays: 365,
  email: syntheticContact.email,
  kind: "financial_selection",
  name: syntheticContact.name,
  phone: syntheticContact.phone,
  preferredContactMethod: "phone",
  topics: ["deposit_selection", "investment_products"],
  utm: { campaign: "synthetic-verification", source: "local-e2e" }
};
const publicHeaders = {
  "content-type": "application/json",
  "idempotency-key": idempotencyKey,
  origin: publicOrigin
};

const unknownField = await request("/consultation-requests", {
  body: JSON.stringify({ ...publicPayload, passport: "must-not-be-accepted" }),
  headers: publicHeaders,
  method: "POST"
});
assertStatus("rejectUnknownPersonalData", unknownField.response.status, 400);

const accepted = await request("/consultation-requests", {
  body: JSON.stringify(publicPayload),
  headers: publicHeaders,
  method: "POST"
});
assertStatus("acceptConsultation", accepted.response.status, 202);
const publicId = accepted.body.publicId;

const repeated = await request("/consultation-requests", {
  body: JSON.stringify(publicPayload),
  headers: publicHeaders,
  method: "POST"
});
assertStatus("repeatIdempotently", repeated.response.status, 202);
if (repeated.body.publicId !== publicId) {
  throw new Error("Idempotent retry returned a different consultation identifier.");
}

const conflictingRetry = await request("/consultation-requests", {
  body: JSON.stringify({ ...publicPayload, desiredTermDays: 730 }),
  headers: publicHeaders,
  method: "POST"
});
assertStatus("rejectConflictingIdempotency", conflictingRetry.response.status, 409);

const login = await request("/crm/auth/login", {
  body: JSON.stringify({ email: credentials.email, password: credentials.password }),
  headers: { "content-type": "application/json", origin: crmOrigin },
  method: "POST"
});
assertStatus("login", login.response.status, 200);
csrfToken = login.body.csrfToken;
const administrator = login.body.user;

const list = await request("/crm/consultation-requests?status=new&limit=100");
assertStatus("listMaskedRequests", list.response.status, 200);
const listed = list.body.items.find((item) => item.publicId === publicId);
if (listed === undefined) {
  throw new Error("The accepted consultation was not found in the CRM list.");
}
const serializedList = JSON.stringify(listed);
if (
  serializedList.includes(syntheticContact.name) ||
  serializedList.includes(syntheticContact.phone) ||
  serializedList.includes(syntheticContact.email)
) {
  throw new Error("The CRM list exposed an unmasked contact.");
}

const detail = await request(`/crm/consultation-requests/${publicId}`);
assertStatus("getMaskedRequest", detail.response.status, 200);
if (JSON.stringify(detail.body.contact).includes(syntheticContact.phone)) {
  throw new Error("The CRM detail exposed a phone without a reveal operation.");
}

const missingCsrf = await request(`/crm/consultation-requests/${publicId}/reveal-contact`, {
  headers: { origin: crmOrigin },
  method: "POST"
});
assertStatus("requireCsrfForReveal", missingCsrf.response.status, 403);

const assigned = await request(`/crm/consultation-requests/${publicId}/assign`, {
  body: JSON.stringify({
    assigneePublicId: administrator.publicId,
    revision: detail.body.revision
  }),
  headers: {
    "content-type": "application/json",
    origin: crmOrigin,
    "x-csrf-token": csrfToken
  },
  method: "POST"
});
assertStatus("assignRequest", assigned.response.status, 200);

const returnedToNew = await request(`/crm/consultation-requests/${publicId}/status`, {
  body: JSON.stringify({ revision: assigned.body.revision, status: "new" }),
  headers: {
    "content-type": "application/json",
    origin: crmOrigin,
    "x-csrf-token": csrfToken
  },
  method: "PATCH"
});
assertStatus("returnRequestToNew", returnedToNew.response.status, 200);

const returnedToWork = await request(`/crm/consultation-requests/${publicId}/status`, {
  body: JSON.stringify({ revision: returnedToNew.body.revision, status: "assigned" }),
  headers: {
    "content-type": "application/json",
    origin: crmOrigin,
    "x-csrf-token": csrfToken
  },
  method: "PATCH"
});
assertStatus("returnRequestToWork", returnedToWork.response.status, 200);

const revealed = await request(`/crm/consultation-requests/${publicId}/reveal-contact`, {
  headers: { origin: crmOrigin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("revealContact", revealed.response.status, 200);
if (
  revealed.body.name !== syntheticContact.name ||
  revealed.body.phone !== syntheticContact.phone ||
  revealed.body.email !== syntheticContact.email
) {
  throw new Error("The explicitly revealed synthetic contact does not match the submission.");
}

const comment = await request(`/crm/consultation-requests/${publicId}/comments`, {
  body: JSON.stringify({ body: "Синтетический внутренний комментарий" }),
  headers: {
    "content-type": "application/json",
    origin: crmOrigin,
    "x-csrf-token": csrfToken
  },
  method: "POST"
});
assertStatus("addComment", comment.response.status, 201);

const contacted = await request(`/crm/consultation-requests/${publicId}/status`, {
  body: JSON.stringify({ revision: returnedToWork.body.revision, status: "contacted" }),
  headers: {
    "content-type": "application/json",
    origin: crmOrigin,
    "x-csrf-token": csrfToken
  },
  method: "PATCH"
});
assertStatus("markContacted", contacted.response.status, 200);

const nextContactAt = new Date(Date.now() + 24 * 60 * 60 * 1_000).toISOString();
const scheduled = await request(`/crm/consultation-requests/${publicId}/status`, {
  body: JSON.stringify({
    nextContactAt,
    revision: contacted.body.revision,
    status: "scheduled"
  }),
  headers: {
    "content-type": "application/json",
    origin: crmOrigin,
    "x-csrf-token": csrfToken
  },
  method: "PATCH"
});
assertStatus("scheduleNextContact", scheduled.response.status, 200);
if (scheduled.body.nextContactAt !== nextContactAt) {
  throw new Error("The next contact date was not persisted in the consultation workflow.");
}
const activityTypes = new Set(scheduled.body.activity.map((item) => item.type));
for (const expectedType of ["assigned", "comment_added", "created", "status_changed"]) {
  if (!activityTypes.has(expectedType)) {
    throw new Error(`The consultation history is missing activity type: ${expectedType}.`);
  }
}

const closed = await request(`/crm/consultation-requests/${publicId}/close`, {
  body: JSON.stringify({ revision: scheduled.body.revision, status: "completed" }),
  headers: {
    "content-type": "application/json",
    origin: crmOrigin,
    "x-csrf-token": csrfToken
  },
  method: "POST"
});
assertStatus("closeRequest", closed.response.status, 200);

const anonymized = await request(`/crm/consultation-requests/${publicId}/anonymize`, {
  body: JSON.stringify({ revision: closed.body.revision }),
  headers: {
    "content-type": "application/json",
    origin: crmOrigin,
    "x-csrf-token": csrfToken
  },
  method: "POST"
});
assertStatus("anonymizeRequest", anonymized.response.status, 200);
if (
  anonymized.body.contact.name !== null ||
  anonymized.body.contact.phone !== null ||
  anonymized.body.contact.email !== null ||
  anonymized.body.nextContactAt !== null ||
  anonymized.body.visitorComment !== null ||
  anonymized.body.comments.some((item) => item.body !== null)
) {
  throw new Error("Anonymization left direct personal data in the CRM representation.");
}

const revealAfterAnonymize = await request(
  `/crm/consultation-requests/${publicId}/reveal-contact`,
  {
    headers: { origin: crmOrigin, "x-csrf-token": csrfToken },
    method: "POST"
  }
);
assertStatus("rejectRevealAfterAnonymize", revealAfterAnonymize.response.status, 410);

const logout = await request("/crm/auth/logout", {
  headers: { origin: crmOrigin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("logout", logout.response.status, 204);

results.personalDataPrinted = false;
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
