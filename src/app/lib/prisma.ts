import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";
import config from "../config";

const globalForPrisma = globalThis as unknown as {
    prisma?: PrismaClient;
};

const createPrismaClient = () => {
    const adapter = new PrismaPg({
        connectionString: config.database_url,
    });

    return new PrismaClient({
        adapter,
        log: config.node_env === "development" ? ["warn", "error"] : ["error"],
    });
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (config.node_env !== "production") {
    globalForPrisma.prisma = prisma;
}

export default prisma;
