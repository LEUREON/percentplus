const apiBaseUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000/api/v1";

export async function GET(
  _request: Request,
  context: { params: Promise<{ publicId: string }> }
): Promise<Response> {
  const { publicId } = await context.params;
  const response = await fetch(
    `${apiBaseUrl}/media/customer-avatars/${encodeURIComponent(publicId)}`,
    { cache: "force-cache" }
  );
  if (!response.ok) return new Response(null, { status: response.status });
  return new Response(await response.arrayBuffer(), {
    headers: {
      "cache-control": "public, max-age=31536000, immutable",
      "content-type": response.headers.get("content-type") ?? "application/octet-stream"
    }
  });
}
