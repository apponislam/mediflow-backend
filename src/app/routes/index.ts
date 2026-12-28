import express from "express";
import { authRoutes } from "../modules/auth/auth.routes";
import { auditLogRoutes } from "../modules/auditLog/auditLog.routes";

const router = express.Router();

const moduleRoutes = [
    {
        path: "/auth",
        route: authRoutes,
    },
    {
        path: "/audit-logs",
        route: auditLogRoutes,
    },
];

moduleRoutes.forEach((route) => router.use(route.path, route.route));

export default router;
