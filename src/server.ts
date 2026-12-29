import http, { Server } from "http";
import app from "./app";
import config from "./app/config";
import prisma from "./app/lib/prisma";
import { seedAdmin } from "./app/modules/auth/auth.seed";
import { seedDemoStaff } from "./app/modules/auth/staff.seed";
import { seedBranches } from "./app/modules/branch/branch.seed";
import { seedDiagnosticTests } from "./app/modules/diagnostic/diagnostic.seed";

let server: Server;

async function main() {
    try {
        await prisma.$connect();
        await prisma.$queryRaw`SELECT 1`;
        console.log("PostgreSQL connected via Prisma.");

        server = http.createServer(app);

        await seedAdmin();
        await seedBranches();
        await seedDemoStaff();
        await seedDiagnosticTests();

        server.listen(config.port, config.ip, () => {
            console.log(`MediFlow API listening on http://${config.ip}:${config.port}`);
        });
    } catch (err) {
        console.error("Server startup failed:", err);
        process.exit(1);
    }
}

main();

const shutdown = (error?: unknown, exitCode = 1, signal?: string) => {
    if (error) console.error(`${signal || "Error"} detected:`, error);
    else if (signal) console.log(`${signal} received. Shutting down gracefully...`);

    const disconnectAndExit = async () => {
        try {
            await prisma.$disconnect();
            console.log("Prisma disconnected.");
        } catch (err) {
            console.error("Error disconnecting Prisma:", err);
        }
        process.exit(exitCode);
    };

    if (server && server.listening) {
        server.closeAllConnections?.();
        server.close(() => {
            console.log("HTTP server closed.");
            void disconnectAndExit();
        });

        setTimeout(() => {
            console.error("Forcefully exiting.");
            process.exit(exitCode);
        }, 5000).unref();
    } else {
        void disconnectAndExit();
    }
};

process.on("unhandledRejection", (reason) => shutdown(reason, 1, "Unhandled Rejection"));
process.on("uncaughtException", (error) => shutdown(error, 1, "Uncaught Exception"));
process.on("SIGINT", () => shutdown(undefined, 0, "SIGINT"));
process.on("SIGTERM", () => shutdown(undefined, 0, "SIGTERM"));

export default app;
