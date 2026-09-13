import type { FastifyRequest } from "fastify";

export interface CrmAuthContext {
  csrfTokenHash: string;
  expiresAt: Date;
  permissions: string[];
  roles: string[];
  sessionId: bigint;
  sessionPublicId: string;
  user: {
    displayName: string;
    email: string;
    id: bigint;
    publicId: string;
  };
}

export type CrmAuthenticatedRequest = FastifyRequest & {
  crmAuth?: CrmAuthContext;
};
