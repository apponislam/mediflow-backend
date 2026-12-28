import crypto from "crypto";
import httpStatus from "http-status";
import { z } from "zod";
import type { DayOfWeek, Prisma } from "../../../generated/prisma/client";
import ApiError from "../../../errors/ApiError";
import type { AuthUser } from "../../../types/global";
import { sendAppointmentConfirmedEmail } from "../../../utils/emailTemplates";
import prisma from "../../lib/prisma";
import { ensureBranchAccess } from "../../lib/branchAccess";
import { auditLogServices } from "../auditLog/auditLog.services";
import { appointmentValidation } from "./appointment.validation";

type BookInput = z.infer<typeof appointmentValidation.bookAppointmentSchema>;
type CancelInput = z.infer<typeof appointmentValidation.cancelAppointmentSchema>;
type RescheduleInput = z.infer<typeof appointmentValidation.rescheduleAppointmentSchema>;
type UpdateStatusInput = z.infer<typeof appointmentValidation.updateStatusSchema>;
type CheckInInput = z.infer<typeof appointmentValidation.checkInSchema>;
type MedicalRecordInput = z.infer<typeof appointmentValidation.upsertMedicalRecordSchema>;

const DAYS: DayOfWeek[] = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

const generateAppointmentCode = () => {
    const year = new Date().getFullYear();
    return `APT-${year}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
};

const makeSlotKey = (doctorId: string, branchId: string, dateStr: string, startTime: string) =>
    `${doctorId}:${branchId}:${dateStr}:${startTime}`;

const validateSlotAvailability = async (doctorId: string, branchId: string, dateStr: string, startTime: string, endTime: string) => {
    const appointmentDate = new Date(dateStr);
    const dayOfWeek = DAYS[appointmentDate.getUTCDay()];

    const [doctor, branch, exception, schedules] = await Promise.all([
        prisma.doctor.findUnique({ where: { id: doctorId, isActive: true }, select: { id: true, consultationFee: true, user: { select: { name: true } } } }),
        prisma.branch.findUnique({ where: { id: branchId, isActive: true }, select: { id: true, name: true } }),
        prisma.scheduleException.findUnique({
            where: { doctorId_branchId_exceptionDate: { doctorId, branchId, exceptionDate: appointmentDate } },
        }),
        prisma.doctorSchedule.findMany({ where: { doctorId, branchId, dayOfWeek, isActive: true } }),
    ]);

    if (!doctor) throw new ApiError(httpStatus.NOT_FOUND, "Doctor not found or inactive.");
    if (!branch) throw new ApiError(httpStatus.NOT_FOUND, "Branch not found or inactive.");
    if (schedules.length === 0) throw new ApiError(httpStatus.BAD_REQUEST, "Doctor has no schedule at this branch on the selected day.");

    if (exception && (exception.type === "UNAVAILABLE" || exception.type === "EMERGENCY_BLOCK")) {
        throw new ApiError(httpStatus.CONFLICT, exception.reason ?? "Doctor is unavailable on this date.");
    }

    const matchingSchedule = schedules.find((s) => {
        const rangeStart = exception?.type === "MODIFIED_HOURS" ? exception.overrideStartTime! : s.startTime;
        const rangeEnd = exception?.type === "MODIFIED_HOURS" ? exception.overrideEndTime! : s.endTime;
        return startTime >= rangeStart && endTime <= rangeEnd;
    });

    if (!matchingSchedule) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Selected time is outside the doctor's available schedule.");
    }

    return {
        doctor,
        branch,
        appointmentDate,
        fee: matchingSchedule.consultationFee ?? doctor.consultationFee,
    };
};

const bookAppointment = async (data: BookInput, actor: AuthUser, ipAddress?: string) => {
    let patientId = data.patientId;
    if (actor.role === "PATIENT") {
        const myPatient = await prisma.patient.findFirst({ where: { userId: actor.id, isDeleted: false }, select: { id: true } });
        if (!myPatient) throw new ApiError(httpStatus.NOT_FOUND, "Patient profile not found.");
        patientId = myPatient.id;
    } else if (!patientId) {
        throw new ApiError(httpStatus.BAD_REQUEST, "patientId is required when booking on behalf of a patient.");
    }

    const patient = await prisma.patient.findFirst({
        where: { id: patientId, isDeleted: false },
        select: { id: true, name: true, email: true, userId: true },
    });
    if (!patient) throw new ApiError(httpStatus.NOT_FOUND, "Patient not found.");

    const { doctor, branch, appointmentDate, fee } = await validateSlotAvailability(
        data.doctorId,
        data.branchId,
        data.appointmentDate,
        data.startTime,
        data.endTime
    );

    const activeSlotKey = makeSlotKey(data.doctorId, data.branchId, data.appointmentDate, data.startTime);

    // PostgreSQL UNIQUE(activeSlotKey) guarantees zero double-booking even under simultaneous requests.
    const appointment = await prisma.$transaction(async (tx) => {
        const currentMax = await tx.appointment.aggregate({
            where: { doctorId: data.doctorId, branchId: data.branchId, appointmentDate },
            _max: { serialNumber: true },
        });
        const serialNumber = (currentMax._max.serialNumber ?? 0) + 1;

        const created = await tx.appointment.create({
            data: {
                appointmentCode: generateAppointmentCode(),
                patientId: patient.id,
                doctorId: data.doctorId,
                branchId: data.branchId,
                appointmentDate,
                startTime: data.startTime,
                endTime: data.endTime,
                serialNumber,
                activeSlotKey,
                status: "CONFIRMED",
                feeSnapshot: fee,
                reason: data.reason,
            },
            include: {
                patient: { select: { id: true, patientCode: true, name: true, phone: true } },
                doctor: { select: { id: true, specialization: true, user: { select: { name: true } } } },
                branch: { select: { id: true, name: true, code: true } },
            },
        });

        await tx.notification.create({
            data: {
                userId: patient.userId,
                patientId: patient.id,
                channel: "IN_APP",
                type: "APPOINTMENT_CONFIRMED",
                title: "Appointment Confirmed",
                message: `Appointment ${created.appointmentCode} with Dr. ${doctor.user.name} on ${data.appointmentDate} at ${data.startTime} (Serial #${serialNumber}).`,
                dedupeKey: `apt-confirmed:${created.id}`,
            },
        });

        return created;
    });

    if (patient.email) {
        sendAppointmentConfirmedEmail(patient.email, patient.name, {
            appointmentCode: appointment.appointmentCode,
            doctorName: `Dr. ${doctor.user.name}`,
            branchName: branch.name,
            date: data.appointmentDate,
            time: data.startTime,
            serialNumber: appointment.serialNumber,
        });
    }

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: data.branchId,
        action: "CREATE",
        entity: "Appointment",
        entityId: appointment.id,
        newValues: { appointmentCode: appointment.appointmentCode, activeSlotKey, serialNumber: appointment.serialNumber },
        ipAddress,
    });

    return appointment;
};

const getAppointments = async (query: { branchId?: string; doctorId?: string; date?: string; status?: string; page?: string; limit?: string }, actor: AuthUser) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.AppointmentWhereInput = {
        ...(query.branchId && { branchId: query.branchId }),
        ...(query.doctorId && { doctorId: query.doctorId }),
        ...(query.date && { appointmentDate: new Date(query.date) }),
        ...(query.status && { status: query.status as Prisma.EnumAppointmentStatusFilter }),
    };

    if (actor.role === "PATIENT") {
        where.patient = { userId: actor.id };
    } else if (actor.role === "DOCTOR") {
        where.doctor = { userId: actor.id };
    }

    const [appointments, total] = await Promise.all([
        prisma.appointment.findMany({
            where,
            skip,
            take: limit,
            orderBy: [{ appointmentDate: "desc" }, { startTime: "asc" }],
            include: {
                patient: { select: { id: true, patientCode: true, name: true, phone: true } },
                doctor: { select: { id: true, specialization: true, user: { select: { name: true } } } },
                branch: { select: { id: true, name: true, code: true } },
                queueEntry: { select: { id: true, serialNumber: true, status: true, priority: true } },
            },
        }),
        prisma.appointment.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
        data: appointments,
        meta: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
    };
};

const getAppointmentById = async (id: string, actor: AuthUser) => {
    const appointment = await prisma.appointment.findUnique({
        where: { id },
        include: {
            patient: { select: { id: true, patientCode: true, name: true, phone: true, email: true, userId: true } },
            doctor: { select: { id: true, specialization: true, userId: true, user: { select: { name: true } } } },
            branch: { select: { id: true, name: true, code: true } },
            queueEntry: true,
            medicalRecord: true,
            invoice: { select: { id: true, invoiceNumber: true, total: true, paidAmount: true, dueAmount: true, status: true } },
        },
    });

    if (!appointment) throw new ApiError(httpStatus.NOT_FOUND, "Appointment not found.");

    if (actor.role === "PATIENT" && appointment.patient.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You are not authorized to view this appointment.");
    }
    if (actor.role === "DOCTOR" && appointment.doctor.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You are not authorized to view this appointment.");
    }
    ensureBranchAccess(actor, appointment.branchId);

    return appointment;
};

const cancelAppointment = async (id: string, data: CancelInput, actor: AuthUser, ipAddress?: string) => {
    const existing = await prisma.appointment.findUnique({
        where: { id },
        include: { patient: { select: { id: true, userId: true } }, doctor: { select: { userId: true } } },
    });

    if (!existing) throw new ApiError(httpStatus.NOT_FOUND, "Appointment not found.");

    if (actor.role === "PATIENT" && existing.patient.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You can only cancel your own appointments.");
    }
    if (actor.role === "DOCTOR" && existing.doctor.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You can only cancel your own appointments.");
    }
    if (data.version !== undefined && existing.version !== data.version) {
        throw new ApiError(httpStatus.CONFLICT, "Appointment was modified by another user. Please refresh and try again.");
    }
    if (["COMPLETED", "CANCELLED", "RESCHEDULED"].includes(existing.status)) {
        throw new ApiError(httpStatus.CONFLICT, `Cannot cancel an appointment with status ${existing.status}.`);
    }

    // Setting activeSlotKey = null releases the slot immediately for other patients.
    const updated = await prisma.appointment.update({
        where: { id },
        data: {
            status: "CANCELLED",
            activeSlotKey: null,
            cancellationReason: data.reason,
            version: { increment: 1 },
        },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: existing.branchId,
        action: "STATUS_CHANGE",
        entity: "Appointment",
        entityId: id,
        oldValues: { status: existing.status },
        newValues: { status: "CANCELLED" },
        reason: data.reason,
        ipAddress,
    });

    return updated;
};

const rescheduleAppointment = async (id: string, data: RescheduleInput, actor: AuthUser, ipAddress?: string) => {
    const existing = await prisma.appointment.findUnique({
        where: { id },
        include: { patient: { select: { id: true, userId: true } }, doctor: { select: { userId: true } } },
    });

    if (!existing) throw new ApiError(httpStatus.NOT_FOUND, "Appointment not found.");

    if (actor.role === "PATIENT" && existing.patient.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You can only reschedule your own appointments.");
    }
    if (["COMPLETED", "CANCELLED", "RESCHEDULED"].includes(existing.status)) {
        throw new ApiError(httpStatus.CONFLICT, `Cannot reschedule an appointment with status ${existing.status}.`);
    }

    const { appointmentDate, fee } = await validateSlotAvailability(
        existing.doctorId,
        existing.branchId,
        data.appointmentDate,
        data.startTime,
        data.endTime
    );

    const newSlotKey = makeSlotKey(existing.doctorId, existing.branchId, data.appointmentDate, data.startTime);

    const rescheduled = await prisma.$transaction(async (tx) => {
        await tx.appointment.update({
            where: { id },
            data: { status: "RESCHEDULED", activeSlotKey: null, cancellationReason: data.reason, version: { increment: 1 } },
        });

        const currentMax = await tx.appointment.aggregate({
            where: { doctorId: existing.doctorId, branchId: existing.branchId, appointmentDate },
            _max: { serialNumber: true },
        });

        return tx.appointment.create({
            data: {
                appointmentCode: generateAppointmentCode(),
                patientId: existing.patientId,
                doctorId: existing.doctorId,
                branchId: existing.branchId,
                appointmentDate,
                startTime: data.startTime,
                endTime: data.endTime,
                serialNumber: (currentMax._max.serialNumber ?? 0) + 1,
                activeSlotKey: newSlotKey,
                status: "CONFIRMED",
                feeSnapshot: fee,
                reason: existing.reason,
                rescheduledFromId: existing.id,
            },
        });
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: existing.branchId,
        action: "CREATE",
        entity: "Appointment",
        entityId: rescheduled.id,
        oldValues: { previousAppointmentId: existing.id },
        newValues: { appointmentCode: rescheduled.appointmentCode, date: data.appointmentDate, startTime: data.startTime },
        reason: data.reason ?? "Rescheduled appointment",
        ipAddress,
    });

    return rescheduled;
};

const checkInAppointment = async (id: string, data: CheckInInput, actor: AuthUser, ipAddress?: string) => {
    const existing = await prisma.appointment.findUnique({
        where: { id },
        include: { queueEntry: true },
    });

    if (!existing) throw new ApiError(httpStatus.NOT_FOUND, "Appointment not found.");
    ensureBranchAccess(actor, existing.branchId);
    if (existing.queueEntry) throw new ApiError(httpStatus.CONFLICT, "Patient is already checked into the queue.");
    if (!["PENDING", "CONFIRMED"].includes(existing.status)) {
        throw new ApiError(httpStatus.CONFLICT, `Cannot check in an appointment with status ${existing.status}.`);
    }

    const result = await prisma.$transaction(async (tx) => {
        const lastEntry = await tx.queueEntry.aggregate({
            where: { branchId: existing.branchId, doctorId: existing.doctorId, queueDate: existing.appointmentDate },
            _max: { serialNumber: true },
        });
        const serialNumber = (lastEntry._max.serialNumber ?? 0) + 1;

        const queueEntry = await tx.queueEntry.create({
            data: {
                appointmentId: existing.id,
                branchId: existing.branchId,
                doctorId: existing.doctorId,
                queueDate: existing.appointmentDate,
                serialNumber,
                status: "WAITING",
                priority: data.priority,
            },
        });

        const appointment = await tx.appointment.update({
            where: { id },
            data: { status: "CHECKED_IN", serialNumber, version: { increment: 1 } },
        });

        return { appointment, queueEntry };
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: existing.branchId,
        action: "STATUS_CHANGE",
        entity: "Appointment",
        entityId: id,
        oldValues: { status: existing.status },
        newValues: { status: "CHECKED_IN", serialNumber: result.queueEntry.serialNumber },
        ipAddress,
    });

    return result;
};

const updateStatus = async (id: string, data: UpdateStatusInput, actor: AuthUser, ipAddress?: string) => {
    const existing = await prisma.appointment.findUnique({
        where: { id },
        include: { doctor: { select: { userId: true } } },
    });

    if (!existing) throw new ApiError(httpStatus.NOT_FOUND, "Appointment not found.");
    if (actor.role === "DOCTOR" && existing.doctor.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You can only update your own appointments.");
    }
    if (data.version !== undefined && existing.version !== data.version) {
        throw new ApiError(httpStatus.CONFLICT, "Appointment was modified by another user. Please refresh.");
    }

    const updated = await prisma.appointment.update({
        where: { id },
        data: {
            status: data.status,
            ...(data.notes !== undefined && { notes: data.notes }),
            ...(data.status === "NO_SHOW" && { activeSlotKey: null }),
            version: { increment: 1 },
        },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: existing.branchId,
        action: "STATUS_CHANGE",
        entity: "Appointment",
        entityId: id,
        oldValues: { status: existing.status },
        newValues: { status: updated.status },
        ipAddress,
    });

    return updated;
};

const upsertMedicalRecord = async (appointmentId: string, data: MedicalRecordInput, actor: AuthUser, ipAddress?: string) => {
    const appointment = await prisma.appointment.findUnique({
        where: { id: appointmentId },
        include: { doctor: { select: { id: true, userId: true } } },
    });

    if (!appointment) throw new ApiError(httpStatus.NOT_FOUND, "Appointment not found.");
    if (actor.role === "DOCTOR" && appointment.doctor.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You can only write medical records for your own patients.");
    }

    const record = await prisma.medicalRecord.upsert({
        where: { appointmentId },
        create: {
            appointmentId,
            patientId: appointment.patientId,
            doctorId: appointment.doctorId,
            branchId: appointment.branchId,
            vitals: data.vitals as Prisma.InputJsonValue | undefined,
            symptoms: data.symptoms,
            diagnosis: data.diagnosis,
            prescription: data.prescription,
            followUpDate: data.followUpDate ? new Date(data.followUpDate) : undefined,
            notes: data.notes,
        },
        update: {
            vitals: data.vitals as Prisma.InputJsonValue | undefined,
            symptoms: data.symptoms,
            diagnosis: data.diagnosis,
            prescription: data.prescription,
            followUpDate: data.followUpDate ? new Date(data.followUpDate) : undefined,
            notes: data.notes,
        },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: appointment.branchId,
        action: "UPDATE",
        entity: "MedicalRecord",
        entityId: record.id,
        reason: "Updated consultation medical record",
        ipAddress,
    });

    return record;
};

export const appointmentServices = {
    bookAppointment,
    getAppointments,
    getAppointmentById,
    cancelAppointment,
    rescheduleAppointment,
    checkInAppointment,
    updateStatus,
    upsertMedicalRecord,
};
