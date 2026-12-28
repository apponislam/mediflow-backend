import httpStatus from "http-status";
import { z } from "zod";
import ApiError from "../../../errors/ApiError";
import type { AuthUser } from "../../../types/global";
import prisma from "../../lib/prisma";
import { ensureBranchAccess } from "../../lib/branchAccess";
import { auditLogServices } from "../auditLog/auditLog.services";
import { queueValidation } from "./queue.validation";

type UpdateQueueStatusInput = z.infer<typeof queueValidation.updateQueueStatusSchema>;

const getLiveQueue = async (branchId: string, doctorId: string, dateStr?: string, actor?: AuthUser) => {
    if (!branchId || !doctorId) {
        throw new ApiError(httpStatus.BAD_REQUEST, "branchId and doctorId query parameters are required.");
    }

    const queueDate = new Date((dateStr || new Date().toISOString().slice(0, 10)));

    const [doctor, entries] = await Promise.all([
        prisma.doctor.findUnique({
            where: { id: doctorId },
            select: { id: true, specialization: true, avgConsultMinutes: true, user: { select: { name: true } } },
        }),
        prisma.queueEntry.findMany({
            where: { branchId, doctorId, queueDate },
            orderBy: [{ priority: "desc" }, { serialNumber: "asc" }],
            include: {
                appointment: {
                    select: {
                        id: true,
                        appointmentCode: true,
                        startTime: true,
                        patient: { select: { id: true, patientCode: true, name: true, userId: true } },
                    },
                },
            },
        }),
    ]);

    if (!doctor) throw new ApiError(httpStatus.NOT_FOUND, "Doctor not found.");

    const currentEntry = entries.find((e) => e.status === "IN_PROGRESS") ?? entries.find((e) => e.status === "CALLED") ?? null;
    const waitingEntries = entries.filter((e) => e.status === "WAITING");
    const isStaff = actor && actor.role !== "PATIENT";

    // Calculate dynamic wait times from position in waiting queue
    const waitPositionMap = new Map<string, number>();
    waitingEntries.forEach((entry, index) => {
        waitPositionMap.set(entry.id, (index + (currentEntry ? 1 : 0)) * doctor.avgConsultMinutes);
    });

    return {
        doctor: { id: doctor.id, name: doctor.user.name, specialization: doctor.specialization, avgConsultMinutes: doctor.avgConsultMinutes },
        queueDate: queueDate.toISOString().slice(0, 10),
        currentServingSerial: currentEntry?.serialNumber ?? null,
        totalWaiting: waitingEntries.length,
        entries: entries.map((e) => ({
            id: e.id,
            serialNumber: e.serialNumber,
            status: e.status,
            priority: e.priority,
            estimatedWaitMinutes: e.status === "WAITING" ? (waitPositionMap.get(e.id) ?? 0) : 0,
            calledAt: e.calledAt,
            startedAt: e.startedAt,
            completedAt: e.completedAt,
            // Protect patient names on public/patient-facing queue views
            patientName: isStaff || (actor && e.appointment.patient.userId === actor.id) ? e.appointment.patient.name : null,
            appointmentCode: isStaff || (actor && e.appointment.patient.userId === actor.id) ? e.appointment.appointmentCode : null,
        })),
    };
};

const getMyQueueStatus = async (actor: AuthUser) => {
    const today = new Date(new Date().toISOString().slice(0, 10));

    const entry = await prisma.queueEntry.findFirst({
        where: {
            queueDate: today,
            status: { in: ["WAITING", "CALLED", "IN_PROGRESS"] },
            appointment: { patient: { userId: actor.id } },
        },
        include: {
            doctor: { select: { id: true, avgConsultMinutes: true, user: { select: { name: true } } } },
            branch: { select: { id: true, name: true, code: true } },
        },
    });

    if (!entry) {
        return null;
    }

    const [aheadCount, currentEntry] = await Promise.all([
        prisma.queueEntry.count({
            where: {
                branchId: entry.branchId,
                doctorId: entry.doctorId,
                queueDate: entry.queueDate,
                status: { in: ["WAITING", "CALLED", "IN_PROGRESS"] },
                serialNumber: { lt: entry.serialNumber },
            },
        }),
        prisma.queueEntry.findFirst({
            where: {
                branchId: entry.branchId,
                doctorId: entry.doctorId,
                queueDate: entry.queueDate,
                status: { in: ["IN_PROGRESS", "CALLED"] },
            },
            orderBy: { serialNumber: "asc" },
            select: { serialNumber: true },
        }),
    ]);

    return {
        queueEntryId: entry.id,
        branch: entry.branch,
        doctor: { id: entry.doctor.id, name: entry.doctor.user.name },
        mySerial: entry.serialNumber,
        currentServingSerial: currentEntry?.serialNumber ?? null,
        patientsAhead: aheadCount,
        estimatedWaitMinutes: aheadCount * entry.doctor.avgConsultMinutes,
        status: entry.status,
    };
};

const updateQueueEntryStatus = async (id: string, data: UpdateQueueStatusInput, actor: AuthUser, ipAddress?: string) => {
    const existing = await prisma.queueEntry.findUnique({
        where: { id },
        include: {
            doctor: { select: { userId: true } },
            appointment: { select: { id: true, patient: { select: { id: true, userId: true } } } },
        },
    });

    if (!existing) throw new ApiError(httpStatus.NOT_FOUND, "Queue entry not found.");
    if (actor.role === "DOCTOR" && existing.doctor.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You can only manage your own patient queue.");
    }
    ensureBranchAccess(actor, existing.branchId);

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
        const entry = await tx.queueEntry.update({
            where: { id },
            data: {
                status: data.status,
                ...(data.status === "CALLED" && { calledAt: now }),
                ...(data.status === "IN_PROGRESS" && { startedAt: now }),
                ...(data.status === "COMPLETED" && { completedAt: now }),
            },
        });

        if (data.status === "IN_PROGRESS") {
            await tx.appointment.update({ where: { id: existing.appointmentId }, data: { status: "IN_PROGRESS", version: { increment: 1 } } });
        } else if (data.status === "COMPLETED") {
            await tx.appointment.update({ where: { id: existing.appointmentId }, data: { status: "COMPLETED", version: { increment: 1 } } });
        }

        if (data.status === "CALLED") {
            await tx.notification.create({
                data: {
                    userId: existing.appointment.patient.userId,
                    patientId: existing.appointment.patient.id,
                    channel: "IN_APP",
                    type: "QUEUE_CALLED",
                    title: "It's Your Turn!",
                    message: `Serial #${existing.serialNumber} has been called. Please proceed to the doctor's room.`,
                    dedupeKey: `queue-called:${existing.id}:${now.getTime()}`,
                },
            });
        }

        return entry;
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: existing.branchId,
        action: "STATUS_CHANGE",
        entity: "QueueEntry",
        entityId: id,
        oldValues: { status: existing.status },
        newValues: { status: updated.status },
        ipAddress,
    });

    return updated;
};

export const queueServices = {
    getLiveQueue,
    getMyQueueStatus,
    updateQueueEntryStatus,
};
