import { getPublicSiteSettings } from "../../../../lib/site-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getPublicSiteSettings();
  if (!settings.aiAccess.publicApiEnabled)
    return Response.json({ detail: "Public API is disabled." }, { status: 404 });
  const base = settings.seo.siteUrl.replace(/\/$/, "");
  return Response.json(
    {
      info: {
        description: settings.aiAccess.summary,
        title: `${settings.seo.siteName} Public API`,
        version: "1.0.0"
      },
      openapi: "3.1.0",
      paths: {
        "/api/open/banks": {
          get: {
            operationId: "listBanks",
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/PublicCatalogResponse" }
                  }
                },
                description: "Published bank directory"
              }
            },
            summary: "List banks"
          }
        },
        "/api/open/deposits": {
          get: {
            operationId: "listDeposits",
            parameters: [
              {
                description: "Amount used to select a matching rate tier",
                in: "query",
                name: "amount",
                schema: { minimum: 0, type: "number" }
              },
              {
                description: "Bank slug",
                in: "query",
                name: "bank",
                schema: { type: "string" }
              },
              {
                description: "Three-letter currency code",
                in: "query",
                name: "currency",
                schema: { default: "RUB", type: "string" }
              },
              {
                description: "Minimum annual percentage rate",
                in: "query",
                name: "rateFrom",
                schema: { minimum: 0, type: "number" }
              },
              {
                in: "query",
                name: "sort",
                schema: {
                  default: "rate_desc",
                  enum: ["rate_desc", "rate_asc", "term_asc", "term_desc"],
                  type: "string"
                }
              },
              {
                description: "Desired term in days",
                in: "query",
                name: "termDays",
                schema: { minimum: 1, type: "integer" }
              }
            ],
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/PublicCatalogResponse" }
                  }
                },
                description: "Published deposit offers"
              }
            },
            summary: "List deposit offers"
          }
        },
        "/api/open/site": {
          get: {
            operationId: "getSiteGuide",
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/SiteGuide" }
                  }
                },
                description: "Site purpose and canonical navigation"
              }
            },
            summary: "Get site guide"
          }
        }
      },
      components: {
        schemas: {
          PublicCatalogResponse: {
            additionalProperties: false,
            properties: {
              canonical: { format: "uri", type: "string" },
              data: {
                additionalProperties: true,
                description: "Current public catalog payload",
                type: "object"
              },
              generatedAt: { format: "date-time", type: "string" }
            },
            required: ["canonical", "data", "generatedAt"],
            type: "object"
          },
          SiteGuide: {
            additionalProperties: false,
            properties: {
              description: { type: "string" },
              name: { type: "string" },
              pages: {
                items: {
                  additionalProperties: false,
                  properties: {
                    description: { type: "string" },
                    title: { type: "string" },
                    url: { format: "uri", type: "string" }
                  },
                  required: ["description", "title", "url"],
                  type: "object"
                },
                type: "array"
              },
              schema: { format: "uri", type: "string" },
              updatedAt: { format: "date-time", type: "string" }
            },
            required: ["description", "name", "pages", "schema", "updatedAt"],
            type: "object"
          }
        }
      },
      servers: [{ url: base }]
    },
    { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } }
  );
}

export function OPTIONS() {
  return new Response(null, {
    headers: { "access-control-allow-methods": "GET, OPTIONS", "access-control-allow-origin": "*" },
    status: 204
  });
}
