import bcrypt from "bcrypt";
import httpStatus from "http-status";
import { z } from "zod";
import type { DayOfWeek, Prisma } from "../../../generated/prisma/client";
import ApiError from "../../../errors/ApiError";
import type { AuthUser } from "../../../types/global";
import { sendScheduleChangedEmail } from "../../../utils/emailTemplates";
import config from "../../config";
import prisma from "../../lib/prisma";
import { auditLogServices } from "../auditLog/auditLog.services";
import { doctorValidation } from "./doctor.validation";

type CreateDoctorInput = z.infer<typeof doctorValidation.createDoctorSchema>;
type UpdateDoctorInput = z.infer<typeof doctorValidation.updateDoctorSchema>;
type CreateScheduleInput = z.infer<typeof doctorValidation.createScheduleSchema>;
type CreateExceptionInput = z.infer<typeof doctorValidation.createExceptionSchema>;

const DAYS: DayOfWeek[] = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
};

const toHHMM = (minutes: number) => {
    const h = Math.floor(minutes / 60).toString().padStart(2, "0");
    const m = (minutes % 60).toString().padStart(2, "0");
    return `${h}:${m}`;
};

const createDoctor = async (data: CreateDoctorInput, actor: AuthUser, ipAddress?: string) => {
    const hashedPassword = await bcrypt.hash(data.password, config.bcrypt_salt_rounds);

    const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
            data: {
                name: data.name,
                email: data.email,
                phone: data.phone,
                password: hashedPassword,
                role: "DOCTOR",
                status: "ACTIVE",
                branchId: data.branchId,
                isEmailVerified: true,
            },
            select: { id: true, name: true, email: true, phone: true, role: true, status: true, branchId: true },
        });

        const doctor = await tx.doctor.create({
            data: {
                userId: user.id,
                specialization: data.specialization,
                qualification: data.qualification,
                licenseNumber: data.licenseNumber,
                consultationFee: data.consultationFee,
                avgConsultMinutes: data.avgConsultMinutes,
            },
            include: { user: { select: { id: true, name: true, email: true, phone: true, branchId: true } } },
        });

        return doctor;
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: data.branchId ?? actor.branchId,
        action: "CREATE",
        entity: "Doctor",
        entityId: created.id,
        newValues: { name: data.name, specialization: created.specialization, licenseNumber: created.licenseNumber },
        ipAddress,
    });

    return created;
};

const getDoctors = async (query: { branchId?: string; specialization?: string; search?: string }) => {
    const where: Prisma.DoctorWhereInput = {
        isActive: true,
        ...(query.specialization && { specialization: { contains: query.specialization, mode: "insensitive" } }),
        ...(query.branchId && {
            schedules: { some: { branchId: query.branchId, isActive: true } },
        }),
        ...(query.search && {
            OR: [
                { user: { name: { contains: query.search, mode: "insensitive" } } },
                { specialization: { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    return prisma.doctor.findMany({
        where,
        include: {
            user: { select: { id: true, name: true, email: true, phone: true } },
            schedules: {
                where: { isActive: true, ...(query.branchId && { branchId: query.branchId }) },
                include: { branch: { select: { id: true, name: true, code: true } } },
                orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
            },
        },
        orderBy: { user: { name: "asc" } },
    });
};

const getDoctorById = async (id: string) => {
    const doctor = await prisma.doctor.findUnique({
        where: { id },
        include: {
            user: { select: { id: true, name: true, email: true, phone: true } },
            schedules: {
                where: { isActive: true },
                include: { branch: { select: { id: true, name: true, code: true } } },
            },
            exceptions: {
                where: { exceptionDate: { gte: new Date(new Date().toISOString().slice(0, 10)) } },
                orderBy: { exceptionDate: "asc" },
            },
        },
    });

    if (!doctor) {
        throw new ApiError(httpStatus.NOT_FOUND, "Doctor not found.");
    }
    return doctor;
};

const updateDoctor = async (id: string, data: UpdateDoctorInput, actor: AuthUser, ipAddress?: string) => {
    const existing = await prisma.doctor.findUnique({ where: { id } });
    if (!existing) throw new ApiError(httpStatus.NOT_FOUND, "Doctor not found.");

    const updated = await prisma.doctor.update({ where: { id }, data });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: actor.branchId,
        action: "UPDATE",
        entity: "Doctor",
        entityId: id,
        oldValues: { specialization: existing.specialization, isActive: existing.isActive },
        newValues: { specialization: updated.specialization, isActive: updated.isActive },
        ipAddress,
    });

    return updated;
};

const ensureDoctorOrAdmin = (doctorUserId: string, actor: AuthUser) => {
    if (actor.role === "DOCTOR" && doctorUserId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You can only manage your own schedule.");
    }
};

const addSchedule = async (doctorId: string, data: CreateScheduleInput, actor: AuthUser, ipAddress?: string) => {
    const doctor = await prisma.doctor.findUnique({ where: { id: doctorId }, select: { id: true, userId: true } });
    if (!doctor) throw new ApiError(httpStatus.NOT_FOUND, "Doctor not found.");
    ensureDoctorOrAdmin(doctor.userId, actor);

    const schedule = await prisma.doctorSchedule.create({
        data: {
            doctorId,
            branchId: data.branchId,
            dayOfWeek: data.dayOfWeek,
            startTime: data.startTime,
            endTime: data.endTime,
            slotDuration: data.slotDuration,
            consultationFee: data.consultationFee,
            roomNumber: data.roomNumber,
        },
        include: { branch: { select: { id: true, name: true, code: true } } },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: data.branchId,
        action: "CREATE",
        entity: "DoctorSchedule",
        entityId: schedule.id,
        newValues: { doctorId, dayOfWeek: data.dayOfWeek, startTime: data.startTime, endTime: data.endTime },
        ipAddress,
    });

    return schedule;
};

const createScheduleException = async (doctorId: string, data: CreateExceptionInput, actor: AuthUser, ipAddress?: string) => {
    const doctor = await prisma.doctor.findUnique({
        where: { id: doctorId },
        include: { user: { select: { id: true, name: true } } },
    });
    if (!doctor) throw new ApiError(httpStatus.NOT_FOUND, "Doctor not found.");
    ensureDoctorOrAdmin(doctor.user.id, actor);

    const branch = await prisma.branch.findUnique({ where: { id: data.branchId }, select: { id: true, name: true } });
    if (!branch) throw new ApiError(httpStatus.NOT_FOUND, "Branch not found.");

    const exceptionDate = new Date(data.exceptionDate);

    // Save exception and auto-notify all affected booked patients atomically
    const result = await prisma.$transaction(async (tx) => {
        const exception = await tx.scheduleException.upsert({
            where: {
                doctorId_branchId_exceptionDate: { doctorId, branchId: data.branchId, exceptionDate },
            },
            create: {
                doctorId,
                branchId: data.branchId,
                exceptionDate,
                type: data.type,
                overrideStartTime: data.overrideStartTime,
                overrideEndTime: data.overrideEndTime,
                reason: data.reason,
                createdById: actor.id,
                patientsNotifiedAt: new Date(),
            },
            update: {
                type: data.type,
                overrideStartTime: data.overrideStartTime,
                overrideEndTime: data.overrideEndTime,
                reason: data.reason,
                createdById: actor.id,
                patientsNotifiedAt: new Date(),
            },
        });

        const affectedAppointments = await tx.appointment.findMany({
            where: {
                doctorId,
                branchId: data.branchId,
                appointmentDate: exceptionDate,
                status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] },
            },
            include: {
                patient: { select: { id: true, userId: true, name: true, email: true } },
            },
        });

        const affectedToNotify = affectedAppointments.filter((appt) => {
            if (data.type !== "MODIFIED_HOURS") return true;
            return appt.startTime < data.overrideStartTime! || appt.endTime > data.overrideEndTime!;
        });

        if (affectedToNotify.length > 0) {
            await tx.notification.createMany({
                data: affectedToNotify.map((appt) => ({
                    userId: appt.patient.userId,
                    patientId: appt.patient.id,
                    channel: "IN_APP",
                    type: "SCHEDULE_CHANGED",
                    title: "Doctor Schedule Updated",
                    message: `Dr. ${doctor.user.name}'s schedule at ${branch.name} on ${data.exceptionDate} has changed${data.reason ? `: ${data.reason}` : "."}`,
                    dedupeKey: `schedule-change:${exception.id}:${appt.id}`,
                })),
                skipDuplicates: true,
            });
        }

        return { exception, affectedToNotify };
    });

    // Fire-and-forget emails to affected patients
    for (const appt of result.affectedToNotify) {
        if (appt.patient.email) {
            sendScheduleChangedEmail(appt.patient.email, appt.patient.name, {
                doctorName: `Dr. ${doctor.user.name}`,
                branchName: branch.name,
                date: data.exceptionDate,
                reason: data.reason,
                rescheduleUrl: `${config.client_url}/appointments/${appt.id}/reschedule`,
            });
        }
    }

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: data.branchId,
        action: "SCHEDULE_OVERRIDE",
        entity: "ScheduleException",
        entityId: result.exception.id,
        newValues: {
            doctorId,
            exceptionDate: data.exceptionDate,
            type: data.type,
            affectedAppointments: result.affectedToNotify.length,
        },
        reason: data.reason,
        ipAddress,
    });

    return {
        exception: result.exception,
        notifiedPatients: result.affectedToNotify.length,
    };
};

const getAvailableSlots = async (doctorId: string, branchId: string, dateStr: string) => {
    if (!branchId || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Query parameters branchId and date (YYYY-MM-DD) are required.");
    }

    const targetDate = new Date(dateStr);
    const dayOfWeek = DAYS[targetDate.getUTCDay()];

    const [doctor, exception, schedules, booked] = await Promise.all([
        prisma.doctor.findUnique({ where: { id: doctorId, isActive: true }, select: { id: true, consultationFee: true } }),
        prisma.scheduleException.findUnique({
            where: { doctorId_branchId_exceptionDate: { doctorId, branchId, exceptionDate: targetDate } },
        }),
        prisma.doctorSchedule.findMany({
            where: { doctorId, branchId, dayOfWeek, isActive: true },
            orderBy: { startTime: "asc" },
        }),
        prisma.appointment.findMany({
            where: { doctorId, branchId, appointmentDate: targetDate, activeSlotKey: { not: null } },
            select: { startTime: true },
        }),
    ]);

    if (!doctor) throw new ApiError(httpStatus.NOT_FOUND, "Doctor not found.");

    if (exception && (exception.type === "UNAVAILABLE" || exception.type === "EMERGENCY_BLOCK")) {
        return { date: dateStr, available: false, reason: exception.reason ?? "Doctor unavailable on this date.", slots: [] };
    }

    const bookedTimes = new Set(booked.map((b) => b.startTime));
    const slots: Array<{ startTime: string; endTime: string; isBooked: boolean; fee: string; roomNumber: string | null }> = [];

    for (const schedule of schedules) {
        const rangeStart = toMinutes(exception?.type === "MODIFIED_HOURS" ? exception.overrideStartTime! : schedule.startTime);
        const rangeEnd = toMinutes(exception?.type === "MODIFIED_HOURS" ? exception.overrideEndTime! : schedule.endTime);

        for (let t = rangeStart; t + schedule.slotDuration <= rangeEnd; t += schedule.slotDuration) {
            const startTime = toHHMM(t);
            const endTime = toHHMM(t + schedule.slotDuration);
            slots.push({
                startTime,
                endTime,
                isBooked: bookedTimes.has(startTime),
                fee: (schedule.consultationFee ?? doctor.consultationFee).toString(),
                roomNumber: schedule.roomNumber,
            });
        }
    }

    return { date: dateStr, available: slots.some((s) => !s.isBooked), slots };
};

export const doctorServices = {
    createDoctor,
    getDoctors,
    getDoctorById,
    updateDoctor,
    addSchedule,
    createScheduleException,
    getAvailableSlots,
};
