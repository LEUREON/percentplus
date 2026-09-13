import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = process.env.CRM_API_BASE_URL ?? "http://127.0.0.1:4000/api/v1";
const origin = process.env.CRM_ORIGIN ?? "http://127.0.0.1:3001";
const credentialsPath = resolve(process.cwd(), ".local/admin-credentials.json");
const administratorCredentials = JSON.parse(await readFile(credentialsPath, "utf8"));
const results = {};

function createClient() {
  let cookie = "";
  return {
    async request(path, options = {}) {
      const headers = new Headers(options.headers);
      if (cookie.length > 0) headers.set("cookie", cookie);
      const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
      const setCookie = response.headers.get("set-cookie");
      if (setCookie !== null) cookie = setCookie.split(";", 1)[0];
      const text = await response.text();
      return { body: text.length === 0 ? undefined : JSON.parse(text), response };
    }
  };
}

function assertStatus(name, actual, expected) {
  results[name] = actual;
  if (actual !== expected) {
    throw new Error(`${name}: expected HTTP ${expected}, received ${actual}`);
  }
}

const admin = createClient();
const unauthorized = await admin.request("/crm/users");
assertStatus("unauthorized", unauthorized.response.status, 401);

const login = await admin.request("/crm/auth/login", {
  body: JSON.stringify(administratorCredentials),
  headers: { "content-type": "application/json", origin },
  method: "POST"
});
assertStatus("administratorLogin", login.response.status, 200);
const csrfToken = login.body.csrfToken;
const mutationHeaders = {
  "content-type": "application/json",
  origin,
  "x-csrf-token": csrfToken
};

const existingUsers = await admin.request("/crm/users?limit=100");
assertStatus("listUsersForCleanup", existingUsers.response.status, 200);
const staleUsers = existingUsers.body.items.filter((user) => user.email.startsWith("crm-user-"));
for (const user of staleUsers) {
  const cleanup = await admin.request(`/crm/users/${user.publicId}/archive`, {
    body: JSON.stringify({ revision: user.revision }),
    headers: mutationHeaders,
    method: "POST"
  });
  assertStatus(`cleanupSyntheticUser:${user.publicId}`, cleanup.response.status, 200);
}
results.cleanedSyntheticUsers = staleUsers.length;

const roleList = await admin.request("/crm/roles");
assertStatus("listRoles", roleList.response.status, 200);
const consultantRole = roleList.body.find((role) => role.code === "financial_consultant");
const advisorRole = roleList.body.find((role) => role.code === "investment_advisor");
if (consultantRole?.assignable !== true || advisorRole?.assignable !== false) {
  throw new Error("The expected role assignment policy was not returned by the API.");
}
results.investmentAdvisorAssignable = false;

const suffix = Date.now().toString(36);
const employee = {
  displayName: `Синтетический консультант ${suffix}`,
  email: `crm-user-${suffix}@example.invalid`,
  password: `Temporary-${suffix}-A9!`,
  roleCodes: ["financial_consultant"]
};

const rejectedAdvisor = await admin.request("/crm/users", {
  body: JSON.stringify({
    ...employee,
    email: `advisor-${suffix}@example.invalid`,
    roleCodes: ["investment_advisor"]
  }),
  headers: mutationHeaders,
  method: "POST"
});
assertStatus("rejectInvestmentAdvisor", rejectedAdvisor.response.status, 409);

const created = await admin.request("/crm/users", {
  body: JSON.stringify(employee),
  headers: mutationHeaders,
  method: "POST"
});
assertStatus("createConsultant", created.response.status, 201);

const duplicate = await admin.request("/crm/users", {
  body: JSON.stringify(employee),
  headers: mutationHeaders,
  method: "POST"
});
assertStatus("rejectDuplicateEmail", duplicate.response.status, 409);

const consultant = createClient();
const consultantLogin = await consultant.request("/crm/auth/login", {
  body: JSON.stringify({ email: employee.email, password: employee.password }),
  headers: { "content-type": "application/json", origin },
  method: "POST"
});
assertStatus("consultantLogin", consultantLogin.response.status, 200);
if (
  !consultantLogin.body.user.permissions.includes("consultations.manage") ||
  consultantLogin.body.user.permissions.includes("identity.users.manage")
) {
  throw new Error("The financial consultant received an unexpected permission set.");
}

const forbiddenUserList = await consultant.request("/crm/users");
assertStatus("consultantCannotManageUsers", forbiddenUserList.response.status, 403);

const roleAdded = await admin.request(`/crm/users/${created.body.publicId}/roles`, {
  body: JSON.stringify({ revision: created.body.revision, roleCode: "catalog_editor" }),
  headers: mutationHeaders,
  method: "POST"
});
assertStatus("addCatalogEditorRole", roleAdded.response.status, 200);

const roleRemoved = await admin.request(
  `/crm/users/${created.body.publicId}/roles/catalog_editor`,
  {
    body: JSON.stringify({ revision: roleAdded.body.revision }),
    headers: mutationHeaders,
    method: "DELETE"
  }
);
assertStatus("removeCatalogEditorRole", roleRemoved.response.status, 200);

const blocked = await admin.request(`/crm/users/${created.body.publicId}`, {
  body: JSON.stringify({ revision: roleRemoved.body.revision, status: "blocked" }),
  headers: mutationHeaders,
  method: "PATCH"
});
assertStatus("blockConsultant", blocked.response.status, 200);

const revokedSession = await consultant.request("/crm/auth/me");
assertStatus("revokeSessionsWhenBlocked", revokedSession.response.status, 401);

const activated = await admin.request(`/crm/users/${created.body.publicId}`, {
  body: JSON.stringify({ revision: blocked.body.revision, status: "active" }),
  headers: mutationHeaders,
  method: "PATCH"
});
assertStatus("activateConsultant", activated.response.status, 200);

const archived = await admin.request(`/crm/users/${created.body.publicId}/archive`, {
  body: JSON.stringify({ revision: activated.body.revision }),
  headers: mutationHeaders,
  method: "POST"
});
assertStatus("archiveConsultant", archived.response.status, 200);

const activeList = await admin.request("/crm/users?limit=100");
assertStatus("listActiveUsers", activeList.response.status, 200);
if (activeList.body.items.some((user) => user.publicId === created.body.publicId)) {
  throw new Error("An archived CRM user remained in the default active list.");
}

const archivedList = await admin.request("/crm/users?status=archived&limit=100");
assertStatus("listArchivedUsers", archivedList.response.status, 200);
if (!archivedList.body.items.some((user) => user.publicId === created.body.publicId)) {
  throw new Error("The archived CRM user was not returned by the archived filter.");
}

results.personalDataPrinted = false;
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
