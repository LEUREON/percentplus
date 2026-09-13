import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = process.env.CRM_API_BASE_URL ?? "http://127.0.0.1:4000/api/v1";
const origin = process.env.CRM_ORIGIN ?? "http://127.0.0.1:3001";
const storedCredentials = JSON.parse(
  await readFile(resolve(process.cwd(), ".local/admin-credentials.json"), "utf8")
);
const credentials = {
  email: process.env.CRM_ADMIN_EMAIL ?? storedCredentials.email,
  password: process.env.CRM_ADMIN_PASSWORD ?? storedCredentials.password
};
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
const login = await admin.request("/crm/auth/login", {
  body: JSON.stringify(credentials),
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

const initialAssignees = await admin.request("/crm/consultation-requests/assignees");
assertStatus("listInitialAssignees", initialAssignees.response.status, 200);
if (!initialAssignees.body.some((item) => item.publicId === login.body.user.publicId)) {
  throw new Error("The active administrator was not returned as an assignee.");
}

const requestList = await admin.request("/crm/consultation-requests?limit=100");
assertStatus("listRequests", requestList.response.status, 200);
const demoRequest = requestList.body.items.find(
  (item) =>
    item.anonymizedAt === null &&
    item.desiredAmount === "750000.00" &&
    item.topics.includes("deposit_selection") &&
    item.topics.includes("investment_products")
);
if (demoRequest === undefined) {
  throw new Error("The synthetic consultation fixture was not found.");
}

const suffix = Date.now().toString(36);
const consultantCredentials = {
  displayName: `Синтетический исполнитель ${suffix}`,
  email: `assignment-${suffix}@example.invalid`,
  password: `Temporary-${suffix}-B7!`,
  roleCodes: ["financial_consultant"]
};
const createdConsultant = await admin.request("/crm/users", {
  body: JSON.stringify(consultantCredentials),
  headers: mutationHeaders,
  method: "POST"
});
assertStatus("createConsultant", createdConsultant.response.status, 201);

const assigneesWithConsultant = await admin.request("/crm/consultation-requests/assignees");
assertStatus("listAssigneesWithConsultant", assigneesWithConsultant.response.status, 200);
if (
  !assigneesWithConsultant.body.some((item) => item.publicId === createdConsultant.body.publicId)
) {
  throw new Error("The active financial consultant was not returned as an assignee.");
}

const assignedToConsultant = await admin.request(
  `/crm/consultation-requests/${demoRequest.publicId}/assign`,
  {
    body: JSON.stringify({
      assigneePublicId: createdConsultant.body.publicId,
      revision: demoRequest.revision
    }),
    headers: mutationHeaders,
    method: "POST"
  }
);
assertStatus("assignToConsultant", assignedToConsultant.response.status, 200);

const consultant = createClient();
const consultantLogin = await consultant.request("/crm/auth/login", {
  body: JSON.stringify({
    email: consultantCredentials.email,
    password: consultantCredentials.password
  }),
  headers: { "content-type": "application/json", origin },
  method: "POST"
});
assertStatus("consultantLogin", consultantLogin.response.status, 200);
const consultantCsrf = consultantLogin.body.csrfToken;

const consultantAssignees = await consultant.request("/crm/consultation-requests/assignees");
assertStatus("consultantAssigneeScope", consultantAssignees.response.status, 200);
if (
  consultantAssignees.body.length !== 1 ||
  consultantAssignees.body[0].publicId !== createdConsultant.body.publicId
) {
  throw new Error(
    "A financial consultant received an assignee directory outside their own account."
  );
}

const consultantQueue = await consultant.request("/crm/consultation-requests?limit=100");
assertStatus("consultantQueue", consultantQueue.response.status, 200);
if (!consultantQueue.body.items.some((item) => item.publicId === demoRequest.publicId)) {
  throw new Error("The assigned request was not returned in the consultant queue.");
}

const forbiddenReassignment = await consultant.request(
  `/crm/consultation-requests/${demoRequest.publicId}/assign`,
  {
    body: JSON.stringify({
      assigneePublicId: login.body.user.publicId,
      revision: assignedToConsultant.body.revision
    }),
    headers: {
      "content-type": "application/json",
      origin,
      "x-csrf-token": consultantCsrf
    },
    method: "POST"
  }
);
assertStatus("rejectConsultantReassignment", forbiddenReassignment.response.status, 403);

const reassignedToAdministrator = await admin.request(
  `/crm/consultation-requests/${demoRequest.publicId}/assign`,
  {
    body: JSON.stringify({
      assigneePublicId: login.body.user.publicId,
      revision: assignedToConsultant.body.revision
    }),
    headers: mutationHeaders,
    method: "POST"
  }
);
assertStatus("reassignToAdministrator", reassignedToAdministrator.response.status, 200);

const archivedConsultant = await admin.request(
  `/crm/users/${createdConsultant.body.publicId}/archive`,
  {
    body: JSON.stringify({ revision: createdConsultant.body.revision }),
    headers: mutationHeaders,
    method: "POST"
  }
);
assertStatus("archiveConsultant", archivedConsultant.response.status, 200);

const finalAssignees = await admin.request("/crm/consultation-requests/assignees");
assertStatus("listFinalAssignees", finalAssignees.response.status, 200);
if (finalAssignees.body.some((item) => item.publicId === createdConsultant.body.publicId)) {
  throw new Error("An archived consultant remained in the assignee list.");
}

results.personalDataPrinted = false;
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
