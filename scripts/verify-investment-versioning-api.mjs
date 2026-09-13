import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = process.env.CRM_API_BASE_URL ?? "http://127.0.0.1:4000/api/v1";
const crmOrigin = process.env.CRM_ORIGIN ?? "http://127.0.0.1:3001";
const credentials = JSON.parse(
  await readFile(resolve(process.cwd(), ".local/admin-credentials.json"), "utf8")
);
const results = {};
let cookie = "";
let csrfToken = "";

async function request(path, options = {}) {
  const headers = new Headers(options.headers);
  if (cookie.length > 0 && path.startsWith("/crm/")) headers.set("cookie", cookie);
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie !== null) cookie = setCookie.split(";", 1)[0];
  const text = await response.text();
  return { body: text.length === 0 ? undefined : JSON.parse(text), response };
}

function assertStatus(name, actual, expected) {
  results[name] = actual;
  if (actual !== expected) {
    throw new Error(`${name}: expected HTTP ${expected}, received ${actual}`);
  }
}

const login = await request("/crm/auth/login", {
  body: JSON.stringify({ email: credentials.email, password: credentials.password }),
  headers: { "content-type": "application/json", origin: crmOrigin },
  method: "POST"
});
assertStatus("login", login.response.status, 200);
csrfToken = login.body.csrfToken;

const banks = await request("/crm/banks");
assertStatus("listBanks", banks.response.status, 200);
const bank = banks.body.items.find((item) => item.status === "active") ?? banks.body.items[0];
if (bank === undefined) throw new Error("No bank is available for the investment workflow check.");

const suffix = Date.now().toString(36);
const create = await request("/crm/investment-products", {
  body: JSON.stringify({
    bankPublicId: bank.publicId,
    capitalProtection: "none",
    currencyCode: "RUB",
    description: "Синтетическая проверка версионности инвестиционного продукта.",
    expectedYieldFrom: "7.0000",
    expectedYieldTo: "11.0000",
    externalCode: `VERIFY-INVEST-${suffix}`,
    horizonFromMonths: 12,
    horizonToMonths: 36,
    liquidity: "medium",
    managementFee: "1.2000",
    minAmount: "10000.00",
    name: `Проверка версий ${suffix}`,
    productType: "mutual_fund",
    qualifiedInvestorRequired: false,
    riskLevel: "medium",
    slug: `verify-investment-${suffix}`,
    sourceUrl: `https://example.test/investments/${suffix}`,
    specialConditions: "Синтетические данные. Не является рекомендацией.",
    summary: "Черновик для проверки публикационного процесса"
  }),
  headers: { "content-type": "application/json", origin: crmOrigin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("createDraftProduct", create.response.status, 201);
const productPublicId = create.body.publicId;
let version = create.body.latestVersion;
if (version.versionNumber !== 1 || version.publicationStatus !== "draft") {
  throw new Error("A new investment product must start with draft version 1.");
}

const listVersions = await request(`/crm/investment-products/${productPublicId}/versions`);
assertStatus("listVersions", listVersions.response.status, 200);

const update = await request(
  `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}`,
  {
    body: JSON.stringify({ managementFee: "1.1000", revision: version.revision }),
    headers: { "content-type": "application/json", origin: crmOrigin, "x-csrf-token": csrfToken },
    method: "PATCH"
  }
);
assertStatus("updateDraft", update.response.status, 200);
version = update.body;

const submit = await request(
  `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}/submit`,
  {
    body: JSON.stringify({ revision: version.revision }),
    headers: { "content-type": "application/json", origin: crmOrigin, "x-csrf-token": csrfToken },
    method: "POST"
  }
);
assertStatus("submitForReview", submit.response.status, 201);
version = submit.body;

const reject = await request(
  `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}/reject`,
  {
    body: JSON.stringify({ comment: "Уточнить раскрытие рисков.", revision: version.revision }),
    headers: { "content-type": "application/json", origin: crmOrigin, "x-csrf-token": csrfToken },
    method: "POST"
  }
);
assertStatus("rejectVersion", reject.response.status, 201);
version = reject.body;

const correct = await request(
  `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}`,
  {
    body: JSON.stringify({
      revision: version.revision,
      specialConditions: "Риск потери капитала раскрыт. Синтетические данные."
    }),
    headers: { "content-type": "application/json", origin: crmOrigin, "x-csrf-token": csrfToken },
    method: "PATCH"
  }
);
assertStatus("correctRejectedVersion", correct.response.status, 200);
version = correct.body;

for (const action of ["submit", "approve"]) {
  const transition = await request(
    `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}/${action}`,
    {
      body: JSON.stringify({ revision: version.revision }),
      headers: {
        "content-type": "application/json",
        origin: crmOrigin,
        "x-csrf-token": csrfToken
      },
      method: "POST"
    }
  );
  assertStatus(
    action === "submit" ? "resubmitVersion" : "approveVersion",
    transition.response.status,
    201
  );
  version = transition.body;
}

const missingIdempotency = await request(
  `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}/publish`,
  {
    body: JSON.stringify({ revision: version.revision }),
    headers: { "content-type": "application/json", origin: crmOrigin, "x-csrf-token": csrfToken },
    method: "POST"
  }
);
assertStatus("requirePublishIdempotencyKey", missingIdempotency.response.status, 400);

const publishHeaders = {
  "content-type": "application/json",
  "idempotency-key": `verify-investment-publish-${suffix}-v1`,
  origin: crmOrigin,
  "x-csrf-token": csrfToken
};
const publish = await request(
  `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}/publish`,
  { body: JSON.stringify({ revision: version.revision }), headers: publishHeaders, method: "POST" }
);
assertStatus("publishVersionOne", publish.response.status, 201);
version = publish.body;

const repeatPublish = await request(
  `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}/publish`,
  { body: JSON.stringify({ revision: "1" }), headers: publishHeaders, method: "POST" }
);
assertStatus("repeatPublishIdempotently", repeatPublish.response.status, 201);

const publicVersionOne = await request(`/investments/${productPublicId}`);
assertStatus("publishedVersionIsPublic", publicVersionOne.response.status, 200);

const currentProduct = await request(`/crm/investment-products/${productPublicId}`);
assertStatus("reloadProduct", currentProduct.response.status, 200);
const createVersionTwo = await request(`/crm/investment-products/${productPublicId}/versions`, {
  body: JSON.stringify({ revision: currentProduct.body.revision }),
  headers: { "content-type": "application/json", origin: crmOrigin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("createVersionTwo", createVersionTwo.response.status, 201);
version = createVersionTwo.body;
if (version.versionNumber !== 2 || version.publicationStatus !== "draft") {
  throw new Error("The second version was not created as a draft.");
}

const updateVersionTwo = await request(
  `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}`,
  {
    body: JSON.stringify({
      expectedYieldFrom: "8.0000",
      expectedYieldTo: "12.0000",
      revision: version.revision
    }),
    headers: { "content-type": "application/json", origin: crmOrigin, "x-csrf-token": csrfToken },
    method: "PATCH"
  }
);
assertStatus("updateVersionTwo", updateVersionTwo.response.status, 200);
version = updateVersionTwo.body;

for (const action of ["submit", "approve", "publish"]) {
  const transition = await request(
    `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}/${action}`,
    {
      body: JSON.stringify({ revision: version.revision }),
      headers: {
        "content-type": "application/json",
        ...(action === "publish"
          ? { "idempotency-key": `verify-investment-publish-${suffix}-v2` }
          : {}),
        origin: crmOrigin,
        "x-csrf-token": csrfToken
      },
      method: "POST"
    }
  );
  assertStatus(
    { approve: "approveVersionTwo", publish: "publishVersionTwo", submit: "submitVersionTwo" }[
      action
    ],
    transition.response.status,
    201
  );
  version = transition.body;
}

const finalVersions = await request(`/crm/investment-products/${productPublicId}/versions`);
assertStatus("listSupersededVersions", finalVersions.response.status, 200);
const versionOne = finalVersions.body.items.find((item) => item.versionNumber === 1);
const versionTwo = finalVersions.body.items.find((item) => item.versionNumber === 2);
if (versionOne?.publicationStatus !== "archived" || versionTwo?.publicationStatus !== "published") {
  throw new Error("Publishing version 2 did not archive version 1 atomically.");
}

const publicVersionTwo = await request(`/investments/${productPublicId}`);
assertStatus("publicCatalogUsesVersionTwo", publicVersionTwo.response.status, 200);
if (publicVersionTwo.body.expectedYieldFrom !== "8.0000") {
  throw new Error("The public catalog did not switch to version 2.");
}

const archiveVersion = await request(
  `/crm/investment-products/${productPublicId}/versions/${version.versionNumber}/archive`,
  {
    body: JSON.stringify({ revision: version.revision }),
    headers: { "content-type": "application/json", origin: crmOrigin, "x-csrf-token": csrfToken },
    method: "POST"
  }
);
assertStatus("archiveCurrentVersion", archiveVersion.response.status, 201);

const hiddenPublicProduct = await request(`/investments/${productPublicId}`);
assertStatus("archivedVersionIsNotPublic", hiddenPublicProduct.response.status, 404);

const productBeforeArchive = await request(`/crm/investment-products/${productPublicId}`);
assertStatus("reloadBeforeProductArchive", productBeforeArchive.response.status, 200);
const archiveProduct = await request(`/crm/investment-products/${productPublicId}/archive`, {
  body: JSON.stringify({ revision: productBeforeArchive.body.revision }),
  headers: { "content-type": "application/json", origin: crmOrigin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("archiveProduct", archiveProduct.response.status, 200);

const logout = await request("/crm/auth/logout", {
  headers: { origin: crmOrigin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("logout", logout.response.status, 204);

console.log(JSON.stringify(results, null, 2));
