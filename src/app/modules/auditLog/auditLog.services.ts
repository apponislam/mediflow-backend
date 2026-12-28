import httpStatus from "http-status";
import type { AuditAction, Prisma } from "../../../generated/prisma/client";
import ApiError from "../../../errors/ApiError";
import prisma from "../../lib/prisma";

type CreateAuditLogInput = {
    userId?: string | null;
    branchId?: string | null;
    action: AuditAction;
    entity: string;
    entityId: string;
    oldValues?: Record<string, unknown>;
    newValues?: Record<string, unknown>;
    reason?: string;
    ipAddress?: string;
};

type AuditLogQuery = {
    userId?: string;
    branchId?: string;
    action?: AuditAction;
    entity?: string;
    entityId?: string;
    from?: string;
    to?: string;
    page?: string | number;
    limit?: string | number;
};

const createAuditLog = async (params: CreateAuditLogInput) => {
    try {
        await prisma.auditLog.create({
            data: {
                userId: params.userId ?? null,
                branchId: params.branchId ?? null,
                action: params.action,
                entity: params.entity,
                entityId: params.entityId,
                oldValues: params.oldValues as Prisma.InputJsonValue | undefined,
                newValues: params.newValues as Prisma.InputJsonValue | undefined,
                reason: params.reason,
                ipAddress: params.ipAddress,
            },
        });
    } catch (error) {
        console.error("Audit log error:", error);
    }
};

const getAuditLogs = async (query: AuditLogQuery) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = {
        ...(query.userId && { userId: query.userId }),
        ...(query.branchId && { branchId: query.branchId }),
        ...(query.action && { action: query.action }),
        ...(query.entity && { entity: query.entity }),
        ...(query.entityId && { entityId: query.entityId }),
        ...((query.from || query.to) && {
            createdAt: {
                ...(query.from && { gte: new Date(query.from) }),
                ...(query.to && { lte: new Date(query.to) }),
            },
        }),
    };

    const [logs, total] = await Promise.all([
        prisma.auditLog.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: "desc" },
            include: {
                user: { select: { id: true, name: true, email: true, role: true } },
                branch: { select: { id: true, name: true, code: true } },
            },
        }),
        prisma.auditLog.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
        data: logs,
        meta: {
            page,
            limit,
            total,
            totalPages,
            hasNext: page < totalPages,
            hasPrev: page > 1,
        },
    };
};

const getAuditLogById = async (id: string) => {
    const log = await prisma.auditLog.findUnique({
        where: { id },
        include: {
            user: { select: { id: true, name: true, email: true, role: true } },
            branch: { select: { id: true, name: true, code: true } },
        },
    });

    if (!log) {
        throw new ApiError(httpStatus.NOT_FOUND, "Audit log not found.");
    }

    return log;
};

export const auditLogServices = {
    createAuditLog,
    getAuditLogs,
    getAuditLogById,
};
