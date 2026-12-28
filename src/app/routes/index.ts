import express from "express";
import { auditLogRoutes } from "../modules/auditLog/auditLog.routes";
import { appointmentRoutes } from "../modules/appointment/appointment.routes";
import { authRoutes } from "../modules/auth/auth.routes";
import { billingRoutes } from "../modules/billing/billing.routes";
import { branchRoutes } from "../modules/branch/branch.routes";
import { dashboardRoutes } from "../modules/dashboard/dashboard.routes";
import { diagnosticRoutes } from "../modules/diagnostic/diagnostic.routes";
import { doctorRoutes } from "../modules/doctor/doctor.routes";
import { notificationRoutes } from "../modules/notification/notification.routes";
import { patientRoutes } from "../modules/patient/patient.routes";
import { queueRoutes } from "../modules/queue/queue.routes";

const router = express.Router();

const moduleRoutes = [
    { path: "/auth", route: authRoutes },
    { path: "/branches", route: branchRoutes },
    { path: "/patients", route: patientRoutes },
    { path: "/doctors", route: doctorRoutes },
    { path: "/appointments", route: appointmentRoutes },
    { path: "/queue", route: queueRoutes },
    { path: "/diagnostics", route: diagnosticRoutes },
    { path: "/billing", route: billingRoutes },
    { path: "/notifications", route: notificationRoutes },
    { path: "/audit-logs", route: auditLogRoutes },
    { path: "/dashboard", route: dashboardRoutes },
];

moduleRoutes.forEach((route) => router.use(route.path, route.route));

export default router;
