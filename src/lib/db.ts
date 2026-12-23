import "server-only";
import { PrismaClient } from "@prisma/client";

/**
 * One shared Prisma client for the whole server.
 *
 * In development Next.js reloads files on every save; without this trick each reload would
 * open a new set of database connections and Neon would run out of them. So we keep the client
 * on `globalThis`, which survives reloads.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
