import { db } from "./src/connection.js";
import { interestRateBands, depositOfferVersions } from "./src/schema/catalog.js";
import { eq } from "drizzle-orm";
import { calculateEffectiveDepositRate } from "@bank-scanner/contracts/deposit-rate";

async function run() {
  const versions = await db.select().from(depositOfferVersions);
  const bands = await db.select().from(interestRateBands);

  const versionMap = new Map();
  for (const v of versions) {
    versionMap.set(v.id, v);
  }

  for (const band of bands) {
    const v = versionMap.get(band.offerVersionId);
    if (!v) continue;

    const newRate = calculateEffectiveDepositRate({
      capitalizationAvailable: v.capitalizationAvailable && v.includeCapitalizationInRate,
      interestPaymentFrequency: v.interestPaymentFrequency,
      nominalRate: Number(band.nominalRate),
      termDays: band.termToDays
    });

    if (newRate !== null) {
      await db.update(interestRateBands).set({
        effectiveRate: String(newRate.toFixed(4))
      }).where(eq(interestRateBands.id, band.id));
      console.log(`Updated band ${band.id}: ${band.effectiveRate} -> ${newRate.toFixed(4)}`);
    }
  }
  console.log("Done");
  process.exit(0);
}

run().catch(console.error);
