import { z } from "zod";

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const bookAppointmentSchema = z
    .object({
        patientId: z.string().uuid().optional(), // Required for staff; auto-resolved for PATIENT role
        doctorId: z.string().uuid(),
        branchId: z.string().uuid(),
        appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
        startTime: z.string().regex(hhmmRegex, "Use HH:mm format"),
        endTime: z.string().regex(hhmmRegex, "Use HH:mm format"),
        reason: z.string().trim().max(500).optional(),
    })
    .refine((d) => d.endTime > d.startTime, {
        message: "endTime must be after startTime",
        path: ["endTime"],
    });

const cancelAppointmentSchema = z.object({
    reason: z.string().trim().max(500).optional(),
    version: z.coerce.number().int().positive().optional(),
});

const rescheduleAppointmentSchema = z
    .object({
        appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
        startTime: z.string().regex(hhmmRegex, "Use HH:mm format"),
        endTime: z.string().regex(hhmmRegex, "Use HH:mm format"),
        reason: z.string().trim().max(500).optional(),
    })
    .refine((d) => d.endTime > d.startTime, {
        message: "endTime must be after startTime",
        path: ["endTime"],
    });

const updateStatusSchema = z.object({
    status: z.enum(["CONFIRMED", "IN_PROGRESS", "COMPLETED", "NO_SHOW"]),
    notes: z.string().trim().max(1000).optional(),
    version: z.coerce.number().int().positive().optional(),
});

const checkInSchema = z.object({
    priority: z.enum(["NORMAL", "FOLLOW_UP", "URGENT"]).default("NORMAL"),
});

const upsertMedicalRecordSchema = z.object({
    vitals: z.record(z.string(), z.unknown()).optional(),
    symptoms: z.string().trim().max(1000).optional(),
    diagnosis: z.string().trim().max(1000).optional(),
    prescription: z.string().trim().max(2000).optional(),
    followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format").optional(),
    notes: z.string().trim().max(1000).optional(),
});

export const appointmentValidation = {
    bookAppointmentSchema,
    cancelAppointmentSchema,
    rescheduleAppointmentSchema,
    updateStatusSchema,
    checkInSchema,
    upsertMedicalRecordSchema,
};
