import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import { auditLogControllers } from "./auditLog.controllers";

const router = Router();

// Read-only, admin-only (audit logs are append-only)
router.get("/", auth, authorize(["SUPER_ADMIN", "ADMIN"]), auditLogControllers.getAuditLogs);
router.get("/:id", auth, authorize(["SUPER_ADMIN", "ADMIN"]), auditLogControllers.getAuditLogById);

export const auditLogRoutes = router;
