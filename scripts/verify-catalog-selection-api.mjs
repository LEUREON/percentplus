const baseUrl = process.env.CRM_API_BASE_URL ?? "http://127.0.0.1:4000/api/v1";
const results = {};

async function request(path) {
  const response = await fetch(`${baseUrl}${path}`);
  const text = await response.text();
  return { body: text.length === 0 ? undefined : JSON.parse(text), response };
}

function assertStatus(name, actual, expected) {
  results[name] = actual;
  if (actual !== expected) {
    throw new Error(`${name}: expected HTTP ${expected}, received ${actual}`);
  }
}

async function verifyCursor(kind, sort, value) {
  const first = await request(`/${kind}?sort=${sort}&limit=1${value}`);
  assertStatus(`${kind}.${sort}.first`, first.response.status, 200);
  if (first.body.items.length !== 1) {
    throw new Error(`${kind}.${sort}: synthetic catalog must contain at least one item.`);
  }
  results[`${kind}.${sort}.firstPublicId`] = first.body.items[0].publicId;

  if (!first.body.pageInfo.hasNextPage || first.body.pageInfo.nextCursor === null) return;

  const cursor = encodeURIComponent(first.body.pageInfo.nextCursor);
  const second = await request(`/${kind}?sort=${sort}&limit=1&cursor=${cursor}${value}`);
  assertStatus(`${kind}.${sort}.second`, second.response.status, 200);
  if (second.body.items[0]?.publicId === first.body.items[0].publicId) {
    throw new Error(`${kind}.${sort}: cursor repeated the first item.`);
  }

  const mismatchedSort = kind === "deposits" ? "rate_asc" : "amount_asc";
  const mismatch = await request(
    `/${kind}?sort=${mismatchedSort}&limit=1&cursor=${cursor}${value}`
  );
  assertStatus(`${kind}.rejectMismatchedCursor`, mismatch.response.status, 400);
}

await verifyCursor("deposits", "rate_desc", "&currency=RUB&amount=500000&termDays=365");
await verifyCursor("investments", "yield_desc", "");

for (const [name, path] of [
  ["deposits.amountSort", "/deposits?currency=RUB&sort=amount_asc&limit=12"],
  ["deposits.termSort", "/deposits?currency=RUB&sort=term_asc&limit=12"],
  ["investments.amountSort", "/investments?sort=amount_asc&limit=12"],
  ["investments.horizonSort", "/investments?sort=horizon_asc&limit=12"],
  [
    "investments.expandedFilters",
    "/investments?sort=yield_desc&capitalProtection=none&qualifiedInvestor=false&yieldFrom=8&limit=12"
  ]
]) {
  const response = await request(path);
  assertStatus(name, response.response.status, 200);
}

console.log(JSON.stringify(results, null, 2));
