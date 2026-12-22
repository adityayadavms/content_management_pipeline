import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import logger from "../logger";

// Prisma 7 requires a driver adapter — it no longer connects directly
const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

interface QueryEvent {
  timestamp: Date;
  query: string;
  params: string;
  duration: number;
  target: string;
}

interface LogEvent {
  timestamp: Date;
  message: string;
  target: string;
}

const prisma = new PrismaClient({
  adapter,
  log: [
    { emit: "event" as const, level: "query" as const },
    { emit: "event" as const, level: "error" as const },
  ],
});

prisma.$on("query", (e: QueryEvent) => {
  logger.debug({ query: e.query, duration: `${e.duration}ms` }, "DB query");
});

prisma.$on("error", (e: LogEvent) => {
  logger.error({ target: e.target }, e.message);
});

export default prisma;