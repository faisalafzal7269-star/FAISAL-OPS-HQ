import { PrismaClient } from "@prisma/client";
import { isDatabaseConfigured } from "./demo";

const globalForPrisma = globalThis as typeof globalThis & { prisma?: PrismaClient };

export function getPrisma(): PrismaClient | null {
  if (!isDatabaseConfigured()) return null;
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient({ log: [] });
  }
  return globalForPrisma.prisma;
}
