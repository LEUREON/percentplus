export function GET(): Response {
  return Response.json({
    service: "crm",
    status: "ok",
    timestamp: new Date().toISOString()
  });
}
