import { z } from "zod";
import type { AuthUser } from "../../../types/global";
import { ensureBranchAccess } from "../../lib/branchAccess";
import prisma from "../../lib/prisma";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();

const roundMoney = (val: number) => Math.round(val * 100) / 100;

const getOverview = async (query: { branchId?: string; date?: string }, actor: AuthUser) => {
    const branchId = query.branchId || (actor.role !== "SUPER_ADMIN" && actor.role !== "ADMIN" && actor.branchId ? actor.branchId : undefined);
    if (branchId) {
        ensureBranchAccess(actor, branchId);
    }

    const parsedDate = dateSchema.safeParse(query.date);
    const dateStr = (parsedDate.success && parsedDate.data) ? parsedDate.data : new Date().toISOString().slice(0, 10);
    const dayStart = new Date(dateStr);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const branchFilter = branchId ? { branchId } : {};

    const [
        activeBranches,
        doctors,
        patients,
        staff,
        auditEvents,
        appointmentsToday,
        activeQueueToday,
        pendingLabOrders,
        readyLabOrders,
        pendingReports,
        pendingRefunds,
        paymentsToday,
        allPayments,
        allRefunds,
        outstanding,
        branches,
        branchAppointments,
        branchLabOrders,
        branchPaymentsToday,
        branchOutstanding,
        recentAuditLogs,
    ] = await Promise.all([
        prisma.branch.count({ where: { isActive: true, ...(branchId && { id: branchId }) } }),
        prisma.doctor.count({
            where: {
                isActive: true,
                ...(branchId && { schedules: { some: { branchId, isActive: true } } }),
            },
        }),
        prisma.patient.count({ where: { isDeleted: false } }),
        prisma.user.count({
            where: {
                isDeleted: false,
                role: { in: ["ADMIN", "RECEPTIONIST", "LAB_TECHNICIAN", "LAB_MANAGER", "ACCOUNTANT"] },
                ...branchFilter,
            },
        }),
        prisma.auditLog.count({ where: branchFilter }),
        prisma.appointment.count({
            where: { ...branchFilter, appointmentDate: dayStart, status: { not: "CANCELLED" } },
        }),
        prisma.queueEntry.count({
            where: { ...branchFilter, queueDate: dayStart, status: { in: ["WAITING", "CALLED", "IN_PROGRESS"] } },
        }),
        prisma.labOrder.count({
            where: { ...branchFilter, status: { in: ["PENDING", "SAMPLE_COLLECTED", "PROCESSING"] } },
        }),
        prisma.labOrder.count({
            where: { ...branchFilter, status: { in: ["PARTIALLY_READY", "READY"] } },
        }),
        prisma.diagnosticReport.count({
            where: {
                status: "PENDING_APPROVAL",
                ...(branchId && { labOrderItem: { labOrder: { branchId } } }),
            },
        }),
        prisma.refund.count({
            where: { ...branchFilter, status: "REQUESTED" },
        }),
        prisma.payment.aggregate({
            where: { ...branchFilter, status: "COMPLETED", paidAt: { gte: dayStart, lt: dayEnd } },
            _sum: { amount: true },
        }),
        prisma.payment.aggregate({
            where: { ...branchFilter, status: "COMPLETED" },
            _sum: { amount: true },
        }),
        prisma.refund.aggregate({
            where: { ...branchFilter, status: "PROCESSED" },
            _sum: { amount: true },
        }),
        prisma.invoice.aggregate({
            where: { ...branchFilter, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
            _sum: { dueAmount: true },
        }),
        prisma.branch.findMany({
            where: { isActive: true, ...(branchId && { id: branchId }) },
            select: { id: true, name: true, code: true },
            orderBy: { name: "asc" },
        }),
        prisma.appointment.groupBy({
            by: ["branchId"],
            where: { ...branchFilter, appointmentDate: dayStart, status: { not: "CANCELLED" } },
            _count: { id: true },
        }),
        prisma.labOrder.groupBy({
            by: ["branchId"],
            where: { ...branchFilter, status: { in: ["PENDING", "SAMPLE_COLLECTED", "PROCESSING"] } },
            _count: { id: true },
        }),
        prisma.payment.groupBy({
            by: ["branchId"],
            where: { ...branchFilter, status: "COMPLETED", paidAt: { gte: dayStart, lt: dayEnd } },
            _sum: { amount: true },
        }),
        prisma.invoice.groupBy({
            by: ["branchId"],
            where: { ...branchFilter, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
            _sum: { dueAmount: true },
        }),
        ["SUPER_ADMIN", "ADMIN"].includes(actor.role)
            ? prisma.auditLog.findMany({
                  where: branchFilter,
                  orderBy: { createdAt: "desc" },
                  take: 8,
                  select: {
                      id: true,
                      action: true,
                      entity: true,
                      entityId: true,
                      reason: true,
                      createdAt: true,
                      user: { select: { id: true, name: true, role: true } },
                      branch: { select: { id: true, name: true, code: true } },
                  },
              })
            : Promise.resolve([]),
    ]);

    const aptMap = new Map(branchAppointments.map((r) => [r.branchId, r._count.id]));
    const labMap = new Map(branchLabOrders.map((r) => [r.branchId, r._count.id]));
    const revMap = new Map(branchPaymentsToday.map((r) => [r.branchId, r._sum.amount?.toString() ?? "0"]));
    const dueMap = new Map(branchOutstanding.map((r) => [r.branchId, r._sum.dueAmount?.toString() ?? "0"]));

    const totalCollected = Number(allPayments._sum.amount ?? 0);
    const totalRefunded = Number(allRefunds._sum.amount ?? 0);

    return {
        date: dateStr,
        totals: {
            activeBranches,
            doctors,
            patients,
            staff,
            auditEvents,
        },
        today: {
            appointments: appointmentsToday,
            activeQueue: activeQueueToday,
            pendingLabOrders,
            readyLabOrders,
            pendingReports,
            pendingRefunds,
            revenueToday: paymentsToday._sum.amount?.toString() ?? "0",
        },
        finance: {
            totalCollected: totalCollected.toFixed(2),
            totalRefunded: totalRefunded.toFixed(2),
            netRevenue: roundMoney(totalCollected - totalRefunded).toFixed(2),
            outstandingBalance: (outstanding._sum.dueAmount ?? 0).toString(),
        },
        branchBreakdown: branches.map((b) => ({
            branchId: b.id,
            name: b.name,
            code: b.code,
            appointmentsToday: aptMap.get(b.id) ?? 0,
            pendingLabOrders: labMap.get(b.id) ?? 0,
            revenueToday: revMap.get(b.id) ?? "0",
            outstandingBalance: dueMap.get(b.id) ?? "0",
        })),
        recentAuditLogs,
    };
};

export const dashboardServices = {
    getOverview,
};
