import type { FastifyRequest } from "fastify";

export interface CustomerAuthContext {
  csrfTokenHash: string;
  expiresAt: Date;
  sessionId: bigint;
  sessionPublicId: string;
  user: {
    avatarUrl: string | null;
    displayName: string;
    email: string;
    id: bigint;
    publicId: string;
  };
}

export type CustomerAuthenticatedRequest = FastifyRequest & {
  customerAuth?: CustomerAuthContext;
};
