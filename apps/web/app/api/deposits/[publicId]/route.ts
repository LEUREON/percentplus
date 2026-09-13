import { NextResponse } from "next/server";

import { getDeposit } from "../../../../lib/catalog";
import type { PublicDepositOfferDetails } from "@bank-scanner/contracts/catalog";

interface DepositRouteContext {
  params: Promise<{ publicId: string }>;
}

function readRate(value: string | null): string | null {
  if (value === null || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,4})?$/.test(value)) return null;
  return value;
}

function readTerm(value: string | null): number | null {
  if (value === null || !/^[1-9][0-9]*$/.test(value)) return null;
  const term = Number(value);
  return Number.isSafeInteger(term) ? term : null;
}

function applySelectedVariant(
  deposit: PublicDepositOfferDetails,
  request: Request
): PublicDepositOfferDetails {
  const { searchParams } = new URL(request.url);
  const matchedRate = readRate(searchParams.get("matchedRate"));
  const matchedTermDays = readTerm(searchParams.get("matchedTermDays"));
  const effectiveRate = readRate(searchParams.get("effectiveRate"));

  if (matchedRate === null || matchedTermDays === null) return deposit;

  const selectedBand = deposit.offer.rateBands.find(
    (band) =>
      matchedTermDays >= band.termFromDays &&
      matchedTermDays <= band.termToDays &&
      Number(band.nominalRate) === Number(matchedRate)
  );

  if (selectedBand === undefined) return deposit;

  return {
    ...deposit,
    offer: {
      ...deposit.offer,
      effectiveRate: selectedBand.effectiveRate ?? effectiveRate ?? deposit.offer.effectiveRate,
      matchedRate: selectedBand.nominalRate,
      matchedTermDays
    }
  };
}

export async function GET(request: Request, { params }: DepositRouteContext) {
  const { publicId } = await params;
  const baseId = publicId.length > 36 ? publicId.slice(0, 36) : publicId;
  const deposit = await getDeposit(baseId);

  if (deposit === null) {
    return NextResponse.json({ message: "Вклад не найден" }, { status: 404 });
  }

  return NextResponse.json(applySelectedVariant(deposit, request), {
    headers: {
      "Cache-Control": "private, max-age=60"
    }
  });
}
