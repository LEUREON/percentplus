import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = process.env.CRM_API_BASE_URL ?? "http://127.0.0.1:4000/api/v1";
const origin = process.env.CRM_ORIGIN ?? "http://127.0.0.1:3001";
const credentialsPath = resolve(process.cwd(), ".local/admin-credentials.json");
const credentials = JSON.parse(await readFile(credentialsPath, "utf8"));
const results = {};
let cookie = "";
let csrfToken = "";

async function request(path, options = {}) {
  const headers = new Headers(options.headers);

  if (cookie.length > 0) {
    headers.set("cookie", cookie);
  }

  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const setCookie = response.headers.get("set-cookie");

  if (setCookie !== null) {
    cookie = setCookie.split(";", 1)[0];
  }

  const text = await response.text();
  const body = text.length === 0 ? undefined : JSON.parse(text);

  return { body, response };
}

function assertStatus(name, actual, expected) {
  results[name] = actual;

  if (actual !== expected) {
    throw new Error(`${name}: expected HTTP ${expected}, received ${actual}`);
  }
}

const unauthorized = await request("/crm/banks");
assertStatus("unauthorized", unauthorized.response.status, 401);

const login = await request("/crm/auth/login", {
  body: JSON.stringify({ email: credentials.email, password: credentials.password }),
  headers: { "content-type": "application/json", origin },
  method: "POST"
});
assertStatus("login", login.response.status, 200);
csrfToken = login.body.csrfToken;

if (!login.body.user.roles.includes("administrator")) {
  throw new Error("The bootstrap user does not have the administrator role.");
}

results.permissionCount = login.body.user.permissions.length;

const me = await request("/crm/auth/me");
assertStatus("me", me.response.status, 200);

const refresh = await request("/crm/auth/refresh", {
  headers: { origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("refresh", refresh.response.status, 200);
csrfToken = refresh.body.csrfToken;

const existingBanks = await request("/crm/banks");
assertStatus("listBanks", existingBanks.response.status, 200);
const staleVerificationBanks = existingBanks.body.items.filter(
  (bank) => bank.description === "Synthetic CRM verification record"
);
const existingProducts = await request("/crm/deposit-products");
assertStatus("listProducts", existingProducts.response.status, 200);
const existingOffers = await request("/crm/deposit-offers");
assertStatus("listOffers", existingOffers.response.status, 200);

for (const bank of staleVerificationBanks) {
  const bankProducts = existingProducts.body.items.filter(
    (product) => product.bank.publicId === bank.publicId
  );

  for (const product of bankProducts) {
    const productOffers = existingOffers.body.items.filter(
      (offer) => offer.product.publicId === product.publicId
    );

    for (const offer of productOffers) {
      const versions = await request(`/crm/deposit-offers/${offer.publicId}/versions`);
      assertStatus(`cleanupListVersions:${offer.publicId}`, versions.response.status, 200);

      for (const version of versions.body.items) {
        if (version.publicationStatus === "archived") {
          continue;
        }

        const cleanupVersion = await request(
          `/crm/deposit-offers/${offer.publicId}/versions/${version.versionNumber}/archive`,
          {
            body: JSON.stringify({ revision: version.revision }),
            headers: {
              "content-type": "application/json",
              origin,
              "x-csrf-token": csrfToken
            },
            method: "POST"
          }
        );
        assertStatus(
          `cleanupVersion:${offer.publicId}:${version.versionNumber}`,
          cleanupVersion.response.status,
          201
        );
      }

      const currentOffer = await request(`/crm/deposit-offers/${offer.publicId}`);
      assertStatus(`cleanupGetOffer:${offer.publicId}`, currentOffer.response.status, 200);
      const cleanupOffer = await request(`/crm/deposit-offers/${offer.publicId}/archive`, {
        body: JSON.stringify({ revision: currentOffer.body.revision }),
        headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
        method: "POST"
      });
      assertStatus(`cleanupOffer:${offer.publicId}`, cleanupOffer.response.status, 201);
    }

    const cleanupProduct = await request(`/crm/deposit-products/${product.publicId}/archive`, {
      body: JSON.stringify({ revision: product.revision }),
      headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
      method: "POST"
    });
    assertStatus(`cleanupProduct:${product.publicId}`, cleanupProduct.response.status, 200);
  }

  const cleanup = await request(`/crm/banks/${bank.publicId}/archive`, {
    body: JSON.stringify({ revision: bank.revision }),
    headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
    method: "POST"
  });
  assertStatus(`cleanupBank:${bank.publicId}`, cleanup.response.status, 200);
}

results.cleanedStaleBanks = staleVerificationBanks.length;

const missingCsrf = await request("/crm/banks", {
  body: JSON.stringify({ name: "Rejected bank", slug: "rejected-bank" }),
  headers: { "content-type": "application/json", origin },
  method: "POST"
});
assertStatus("missingCsrf", missingCsrf.response.status, 403);

const suffix = Date.now().toString(36);
const createdBank = await request("/crm/banks", {
  body: JSON.stringify({
    description: "Synthetic CRM verification record",
    name: `Verification Bank ${suffix}`,
    slug: `verification-bank-${suffix}`,
    status: "active"
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("createBank", createdBank.response.status, 201);

const updatedBank = await request(`/crm/banks/${createdBank.body.publicId}`, {
  body: JSON.stringify({
    name: `${createdBank.body.name} Updated`,
    revision: createdBank.body.revision
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "PATCH"
});
assertStatus("updateBank", updatedBank.response.status, 200);

const createdProduct = await request("/crm/deposit-products", {
  body: JSON.stringify({
    bankPublicId: createdBank.body.publicId,
    name: `Verification Deposit ${suffix}`,
    slug: `verification-deposit-${suffix}`,
    status: "active",
    summary: "Synthetic CRM verification record"
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("createProduct", createdProduct.response.status, 201);

const updatedProduct = await request(`/crm/deposit-products/${createdProduct.body.publicId}`, {
  body: JSON.stringify({
    revision: createdProduct.body.revision,
    summary: "Synthetic CRM verification record updated"
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "PATCH"
});
assertStatus("updateProduct", updatedProduct.response.status, 200);

const createdOffer = await request("/crm/deposit-offers", {
  body: JSON.stringify({
    depositProductPublicId: createdProduct.body.publicId,
    externalCode: `verification-${suffix}`,
    slug: `verification-offer-${suffix}`
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("createOffer", createdOffer.response.status, 201);

const updatedOffer = await request(`/crm/deposit-offers/${createdOffer.body.publicId}`, {
  body: JSON.stringify({
    externalCode: `verification-updated-${suffix}`,
    revision: createdOffer.body.revision
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "PATCH"
});
assertStatus("updateOffer", updatedOffer.response.status, 200);

const createdVersion = await request(`/crm/deposit-offers/${createdOffer.body.publicId}/versions`, {
  body: JSON.stringify({
    capitalizationAvailable: false,
    currencyCode: "RUB",
    earlyTerminationRule: "demand_rate",
    interestPaymentFrequency: "at_maturity",
    maxAmount: "5000000.00",
    maxTermDays: 365,
    minAmount: "100000.00",
    minTermDays: 181,
    openingChannel: "online",
    replenishmentAvailable: true,
    sourceCheckedAt: new Date().toISOString(),
    sourceUrl: "https://example.test/synthetic-deposit",
    specialConditions: "Synthetic CRM verification record"
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("createVersion", createdVersion.response.status, 201);

const versionPath = `/crm/deposit-offers/${createdOffer.body.publicId}/versions/${createdVersion.body.versionNumber}`;
const firstRate = await request(`${versionPath}/rate-bands`, {
  body: JSON.stringify({
    amountFrom: "100000.00",
    amountTo: "5000000.00",
    nominalRate: "16.0000",
    termFromDays: 181,
    termToDays: 365,
    versionRevision: createdVersion.body.revision
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("createRateBand", firstRate.response.status, 201);

const firstRateBand = firstRate.body.rateBands[0];
const updatedRate = await request(`${versionPath}/rate-bands/${firstRateBand.publicId}`, {
  body: JSON.stringify({
    nominalRate: "16.2500",
    revision: firstRateBand.revision,
    versionRevision: firstRate.body.revision
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "PATCH"
});
assertStatus("updateRateBand", updatedRate.response.status, 200);

const overlappingRate = await request(`${versionPath}/rate-bands`, {
  body: JSON.stringify({
    amountFrom: "500000.00",
    amountTo: "1000000.00",
    nominalRate: "16.5000",
    termFromDays: 200,
    termToDays: 300,
    versionRevision: updatedRate.body.revision
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("createOverlappingRateBand", overlappingRate.response.status, 201);

const overlapSubmit = await request(`${versionPath}/submit`, {
  body: JSON.stringify({ revision: overlappingRate.body.revision }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("rejectOverlappingRates", overlapSubmit.response.status, 409);

const secondRateBand = overlappingRate.body.rateBands.find(
  (rateBand) => rateBand.publicId !== firstRateBand.publicId
);
const deletedRate = await request(`${versionPath}/rate-bands/${secondRateBand.publicId}`, {
  body: JSON.stringify({
    revision: secondRateBand.revision,
    versionRevision: overlappingRate.body.revision
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "DELETE"
});
assertStatus("deleteRateBand", deletedRate.response.status, 200);

const firstSubmit = await request(`${versionPath}/submit`, {
  body: JSON.stringify({ revision: deletedRate.body.revision }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("submitVersion", firstSubmit.response.status, 201);

const rejectedVersion = await request(`${versionPath}/reject`, {
  body: JSON.stringify({
    comment: "Synthetic verification rejection",
    revision: firstSubmit.body.revision
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("rejectVersion", rejectedVersion.response.status, 201);

const correctedVersion = await request(versionPath, {
  body: JSON.stringify({
    revision: rejectedVersion.body.revision,
    specialConditions: "Synthetic CRM verification record corrected"
  }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "PATCH"
});
assertStatus("correctRejectedVersion", correctedVersion.response.status, 200);

const secondSubmit = await request(`${versionPath}/submit`, {
  body: JSON.stringify({ revision: correctedVersion.body.revision }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("resubmitVersion", secondSubmit.response.status, 201);

const approvedVersion = await request(`${versionPath}/approve`, {
  body: JSON.stringify({ revision: secondSubmit.body.revision }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("approveVersion", approvedVersion.response.status, 201);

const missingIdempotencyKey = await request(`${versionPath}/publish`, {
  body: JSON.stringify({ revision: approvedVersion.body.revision }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("requirePublishIdempotencyKey", missingIdempotencyKey.response.status, 400);

const publishHeaders = {
  "content-type": "application/json",
  "idempotency-key": `verification-${suffix}`,
  origin,
  "x-csrf-token": csrfToken
};
const publishedVersion = await request(`${versionPath}/publish`, {
  body: JSON.stringify({ revision: approvedVersion.body.revision }),
  headers: publishHeaders,
  method: "POST"
});
assertStatus("publishVersion", publishedVersion.response.status, 201);

const repeatedPublish = await request(`${versionPath}/publish`, {
  body: JSON.stringify({ revision: approvedVersion.body.revision }),
  headers: publishHeaders,
  method: "POST"
});
assertStatus("repeatPublish", repeatedPublish.response.status, 201);

const publicOffer = await request(`/deposit-offers/${createdOffer.body.publicId}`);
assertStatus("publishedOfferIsPublic", publicOffer.response.status, 200);

const archivedVersion = await request(`${versionPath}/archive`, {
  body: JSON.stringify({ revision: publishedVersion.body.revision }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("archiveVersion", archivedVersion.response.status, 201);

const offerAfterArchive = await request(`/crm/deposit-offers/${createdOffer.body.publicId}`);
assertStatus("getOfferAfterVersionArchive", offerAfterArchive.response.status, 200);

const archivedOffer = await request(`/crm/deposit-offers/${createdOffer.body.publicId}/archive`, {
  body: JSON.stringify({ revision: offerAfterArchive.body.revision }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("archiveOffer", archivedOffer.response.status, 201);

const archivedProduct = await request(
  `/crm/deposit-products/${createdProduct.body.publicId}/archive`,
  {
    body: JSON.stringify({ revision: updatedProduct.body.revision }),
    headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
    method: "POST"
  }
);
assertStatus("archiveProduct", archivedProduct.response.status, 200);

const archivedBank = await request(`/crm/banks/${createdBank.body.publicId}/archive`, {
  body: JSON.stringify({ revision: updatedBank.body.revision }),
  headers: { "content-type": "application/json", origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("archiveBank", archivedBank.response.status, 200);

const logout = await request("/crm/auth/logout", {
  headers: { origin, "x-csrf-token": csrfToken },
  method: "POST"
});
assertStatus("logout", logout.response.status, 204);

const revoked = await request("/crm/auth/me");
assertStatus("revokedSession", revoked.response.status, 401);

process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
