import type { PrismaClient } from "@prisma/client";

/** Tables that hold OAuth refresh tokens and other live credentials. */
const CREDENTIAL_MODELS = new Set(["connection", "sharedSecret"]);

/**
 * Seed, sample purge, and demo cleanup receive this client.
 * Any read or write of a credential table throws before Prisma runs.
 */
export function blockCredentialTables(prisma: PrismaClient): PrismaClient {
  return new Proxy(prisma, {
    get(target, prop, receiver) {
      if (typeof prop === "string" && CREDENTIAL_MODELS.has(prop)) {
        throw new Error(
          `Cleanup refused to touch ${prop}. Connection and shared-secret rows are not demo data.`,
        );
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
