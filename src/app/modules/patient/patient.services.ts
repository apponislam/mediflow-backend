import crypto from "crypto";
import httpStatus from "http-status";
import { z } from "zod";
import type { Prisma } from "../../../generated/prisma/client";
import ApiError from "../../../errors/ApiError";
import type { AuthUser } from "../../../types/global";
import prisma from "../../lib/prisma";
import { auditLogServices } from "../auditLog/auditLog.services";
import { patientValidation } from "./patient.validation";

type CreatePatientInput = z.infer<typeof patientValidation.createPatientSchema>;
type UpdatePatientInput = z.infer<typeof patientValidation.updatePatientSchema>;

const generateUniquePatientCode = async (maxAttempts = 5): Promise<string> => {
    const year = new Date().getFullYear();

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const random = crypto.randomBytes(4).toString("hex").toUpperCase();
        const code = `MF-${year}-${random}`;
        const existing = await prisma.patient.findUnique({ where: { patientCode: code }, select: { id: true } });
        if (!existing) return code;
    }

    throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Could not generate a unique patient code.");
};

const createPatient = async (data: CreatePatientInput, actor: AuthUser, ipAddress?: string) => {
    // Prevent duplicate walk-in registration across branches by warning on exact phone + name match
    const possibleDuplicate = await prisma.patient.findFirst({
        where: {
            phone: data.phone,
            name: { equals: data.name, mode: "insensitive" },
            isDeleted: false,
        },
        select: { id: true, patientCode: true, name: true, phone: true },
    });

    if (possibleDuplicate) {
        throw new ApiError(
            httpStatus.CONFLICT,
            `Patient already registered with code ${possibleDuplicate.patientCode}. Use the existing unified record across branches.`
        );
    }

    const patientCode = await generateUniquePatientCode();

    const patient = await prisma.patient.create({
        data: {
            patientCode,
            name: data.name,
            phone: data.phone,
            email: data.email,
            dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : undefined,
            gender: data.gender,
            bloodGroup: data.bloodGroup,
            allergies: data.allergies,
            address: data.address,
            emergencyContact: data.emergencyContact,
        },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: actor.branchId,
        action: "CREATE",
        entity: "Patient",
        entityId: patient.id,
        newValues: { patientCode: patient.patientCode, name: patient.name },
        reason: "Registered unified walk-in patient",
        ipAddress,
    });

    return patient;
};

const getPatients = async (query: { search?: string; page?: string; limit?: string }) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.PatientWhereInput = {
        isDeleted: false,
        ...(query.search && {
            OR: [
                { patientCode: { contains: query.search, mode: "insensitive" } },
                { name: { contains: query.search, mode: "insensitive" } },
                { phone: { contains: query.search, mode: "insensitive" } },
                { email: { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    const [patients, total] = await Promise.all([
        prisma.patient.findMany({ where, skip, take: limit, orderBy: { createdAt: "desc" } }),
        prisma.patient.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
        data: patients,
        meta: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
    };
};

const getMyProfile = async (actor: AuthUser) => {
    const patient = await prisma.patient.findFirst({
        where: { userId: actor.id, isDeleted: false },
    });
    if (!patient) {
        throw new ApiError(httpStatus.NOT_FOUND, "Patient profile not found.");
    }
    return patient;
};

const getPatientById = async (id: string, actor: AuthUser, ipAddress?: string) => {
    const patient = await prisma.patient.findFirst({
        where: { id, isDeleted: false },
        include: {
            appointments: {
                orderBy: { appointmentDate: "desc" },
                take: 10,
                include: {
                    doctor: { select: { id: true, specialization: true, user: { select: { name: true } } } },
                    branch: { select: { id: true, name: true, code: true } },
                },
            },
            labOrders: {
                orderBy: { createdAt: "desc" },
                take: 10,
                select: { id: true, orderCode: true, status: true, priority: true, createdAt: true },
            },
            medicalRecords: {
                orderBy: { createdAt: "desc" },
                take: 10,
                select: { id: true, diagnosis: true, followUpDate: true, createdAt: true },
            },
        },
    });

    if (!patient) {
        throw new ApiError(httpStatus.NOT_FOUND, "Patient not found.");
    }

    if (actor.role === "PATIENT" && patient.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You are not authorized to view this patient record.");
    }

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: actor.branchId,
        action: "ACCESS_SENSITIVE",
        entity: "Patient",
        entityId: id,
        reason: "Viewed unified patient record",
        ipAddress,
    });

    return patient;
};

const updatePatient = async (id: string, data: UpdatePatientInput, actor: AuthUser, ipAddress?: string) => {
    const existing = await prisma.patient.findFirst({ where: { id, isDeleted: false } });
    if (!existing) {
        throw new ApiError(httpStatus.NOT_FOUND, "Patient not found.");
    }

    if (actor.role === "PATIENT" && existing.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You are not authorized to update this patient record.");
    }

    const updated = await prisma.patient.update({
        where: { id },
        data: {
            ...(data.name !== undefined && { name: data.name }),
            ...(data.phone !== undefined && { phone: data.phone }),
            ...(data.email !== undefined && { email: data.email }),
            ...(data.dateOfBirth !== undefined && { dateOfBirth: new Date(data.dateOfBirth) }),
            ...(data.gender !== undefined && { gender: data.gender }),
            ...(data.bloodGroup !== undefined && { bloodGroup: data.bloodGroup }),
            ...(data.allergies !== undefined && { allergies: data.allergies }),
            ...(data.address !== undefined && { address: data.address }),
            ...(data.emergencyContact !== undefined && { emergencyContact: data.emergencyContact }),
        },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: actor.branchId,
        action: "UPDATE",
        entity: "Patient",
        entityId: id,
        oldValues: { name: existing.name, phone: existing.phone },
        newValues: { name: updated.name, phone: updated.phone },
        ipAddress,
    });

    return updated;
};

export const patientServices = {
    createPatient,
    getPatients,
    getMyProfile,
    getPatientById,
    updatePatient,
};
