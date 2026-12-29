import httpStatus from "http-status";
import { z } from "zod";
import ApiError from "../../../errors/ApiError";
import type { AuthUser } from "../../../types/global";
import prisma from "../../lib/prisma";
import { auditLogServices } from "../auditLog/auditLog.services";
import { branchValidation } from "./branch.validation";

type CreateBranchInput = z.infer<typeof branchValidation.createBranchSchema>;
type UpdateBranchInput = z.infer<typeof branchValidation.updateBranchSchema>;

export const generateUniqueBranchCode = async (name: string): Promise<string> => {
    const prefix =
        name
            .replace(/[^a-zA-Z0-9]/g, "")
            .toUpperCase()
            .slice(0, 3)
            .padEnd(3, "X") || "BRN";

    for (let num = 1; num <= 999; num++) {
        const candidate = `${prefix}-${String(num).padStart(2, "0")}`;
        const existing = await prisma.branch.findUnique({
            where: { code: candidate },
            select: { id: true },
        });
        if (!existing) {
            return candidate;
        }
    }

    throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Could not generate a unique branch code.");
};

const createBranch = async (data: CreateBranchInput, actor: AuthUser, ipAddress?: string) => {
    const code = data.code || (await generateUniqueBranchCode(data.name));
    const branch = await prisma.branch.create({ data: { ...data, code } });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: branch.id,
        action: "CREATE",
        entity: "Branch",
        entityId: branch.id,
        newValues: { name: branch.name, code: branch.code },
        ipAddress,
    });

    return branch;
};

const getBranches = async (includeInactive = false) => {
    return prisma.branch.findMany({
        where: includeInactive ? undefined : { isActive: true },
        orderBy: { name: "asc" },
    });
};

const getBranchById = async (id: string) => {
    const branch = await prisma.branch.findUnique({ where: { id } });
    if (!branch) {
        throw new ApiError(httpStatus.NOT_FOUND, "Branch not found.");
    }
    return branch;
};

const updateBranch = async (id: string, data: UpdateBranchInput, actor: AuthUser, ipAddress?: string) => {
    const existing = await prisma.branch.findUnique({ where: { id } });
    if (!existing) {
        throw new ApiError(httpStatus.NOT_FOUND, "Branch not found.");
    }

    const updated = await prisma.branch.update({ where: { id }, data });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: id,
        action: "UPDATE",
        entity: "Branch",
        entityId: id,
        oldValues: { name: existing.name, isActive: existing.isActive },
        newValues: { name: updated.name, isActive: updated.isActive },
        ipAddress,
    });

    return updated;
};

const getBranchSummary = async (branchId: string, dateStr?: string) => {
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) {
        throw new ApiError(httpStatus.NOT_FOUND, "Branch not found.");
    }

    const targetDate = dateStr ? new Date(dateStr) : new Date();
    const dayStart = new Date(targetDate.toISOString().slice(0, 10));
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const [
        appointmentsToday,
        activeQueueCount,
        pendingLabOrders,
        readyLabOrders,
        paymentsToday,
        outstandingInvoices,
    ] = await Promise.all([
        prisma.appointment.count({
            where: { branchId, appointmentDate: dayStart, status: { not: "CANCELLED" } },
        }),
        prisma.queueEntry.count({
            where: { branchId, queueDate: dayStart, status: { in: ["WAITING", "CALLED", "IN_PROGRESS"] } },
        }),
        prisma.labOrder.count({
            where: { branchId, status: { in: ["PENDING", "SAMPLE_COLLECTED", "PROCESSING"] } },
        }),
        prisma.labOrder.count({
            where: { branchId, status: { in: ["PARTIALLY_READY", "READY"] } },
        }),
        prisma.payment.aggregate({
            where: { branchId, status: "COMPLETED", paidAt: { gte: dayStart, lt: dayEnd } },
            _sum: { amount: true },
        }),
        prisma.invoice.aggregate({
            where: { branchId, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
            _sum: { dueAmount: true },
        }),
    ]);

    return {
        branch: { id: branch.id, name: branch.name, code: branch.code },
        date: dayStart.toISOString().slice(0, 10),
        appointmentsToday,
        activeQueueCount,
        pendingLabOrders,
        readyLabOrders,
        revenueToday: paymentsToday._sum.amount?.toString() ?? "0",
        outstandingBalance: outstandingInvoices._sum.dueAmount?.toString() ?? "0",
    };
};

export const branchServices = {
    createBranch,
    getBranches,
    getBranchById,
    updateBranch,
    getBranchSummary,
};
