import {
  depositApiSchemas,
  extraDepositParameters,
  paginationParameters
} from "../../../../lib/public-api-schema";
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
        version: "1.1.0"
      },
      openapi: "3.1.0",
      paths: {
        "/api/open/banks": {
          get: {
            operationId: "listBanks",
            parameters: [
              ...paginationParameters,
              { in: "query", name: "query", schema: { type: "string" } }
            ],
            responses: {
              "400": { description: "Invalid query parameters" },
              "404": { description: "Public API is disabled or item is not published" },
              "503": { description: "Catalog temporarily unavailable" },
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
              ...extraDepositParameters,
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
                description: "Three-letter currency code; omit to include all currencies",
                in: "query",
                name: "currency",
                schema: { type: "string" }
              },
              {
                description: "Minimum annual percentage rate",
                in: "query",
                name: "rateFrom",
                schema: { minimum: 0, maximum: 100, type: "number" }
              },
              {
                in: "query",
                name: "sort",
                schema: {
                  default: "rate_desc",
                  enum: ["rate_desc", "income_desc", "rate_asc", "amount_asc", "term_asc"],
                  type: "string"
                }
              },
              {
                description:
                  "One or up to 16 comma-separated terms in days; cannot combine with termFromDays/termToDays",
                in: "query",
                name: "termDays",
                schema: { type: "string", pattern: "^[0-9]+(?:,[0-9]+)*$" }
              }
            ],
            responses: {
              "400": { description: "Invalid query parameters" },
              "404": { description: "Public API is disabled or item is not published" },
              "503": { description: "Catalog temporarily unavailable" },
              "200": {
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/DepositCatalogResponse" }
                  }
                },
                description: "Published deposit offers"
              }
            },
            summary: "List deposit offers"
          }
        },
        "/api/open/deposits/{publicId}": {
          get: {
            operationId: "getDeposit",
            summary: "Published product details with all rate-specific conditions",
            parameters: [
              {
                in: "path",
                name: "publicId",
                required: true,
                schema: { type: "string", format: "uuid" }
              }
            ],
            responses: {
              "400": { description: "Invalid query parameters" },
              "404": { description: "Public API is disabled or item is not published" },
              "503": { description: "Catalog temporarily unavailable" },
              "200": {
                description: "Published product",
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/DepositDetailResponse" }
                  }
                }
              }
            }
          }
        },
        "/api/open/site": {
          get: {
            operationId: "getSiteGuide",
            responses: {
              "400": { description: "Invalid query parameters" },
              "404": { description: "Public API is disabled or item is not published" },
              "503": { description: "Catalog temporarily unavailable" },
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
          ...depositApiSchemas,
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
              dataGuide: { type: "string" },
              endpoints: { type: "object", additionalProperties: { type: "string" } },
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
