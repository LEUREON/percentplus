import { NextResponse } from "next/server";

const apiBaseUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000/api/v1";

interface DepositFeedbackRouteContext {
  params: Promise<{ publicId: string }>;
}

export async function POST(request: Request, { params }: DepositFeedbackRouteContext) {
  const { publicId } = await params;
  const baseId = publicId.length > 36 ? publicId.slice(0, 36) : publicId;

  try {
    const response = await fetch(
      `${apiBaseUrl}/deposit-offers/${encodeURIComponent(baseId)}/data-issues`,
      {
        body: await request.text(),
        headers: { "content-type": "application/json" },
        method: "POST"
      }
    );
    const body = (await response.json().catch(() => ({ message: "Не удалось отправить сообщение." }))) as unknown;
    return NextResponse.json(body, { status: response.status });
  } catch {
    return NextResponse.json({ message: "Сервис обратной связи временно недоступен." }, { status: 503 });
  }
}
