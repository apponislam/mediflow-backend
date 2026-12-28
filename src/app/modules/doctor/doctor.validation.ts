import { z } from "zod";

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const createDoctorSchema = z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(8).max(128),
    phone: z.string().trim().min(7).max(30).optional(),
    branchId: z.string().uuid().optional(),
    specialization: z.string().trim().min(2).max(120),
    qualification: z.string().trim().max(200).optional(),
    licenseNumber: z.string().trim().max(60).optional(),
    consultationFee: z.coerce.number().min(0),
    avgConsultMinutes: z.coerce.number().int().min(5).max(120).default(15),
});

const updateDoctorSchema = z.object({
    specialization: z.string().trim().min(2).max(120).optional(),
    qualification: z.string().trim().max(200).nullable().optional(),
    licenseNumber: z.string().trim().max(60).nullable().optional(),
    consultationFee: z.coerce.number().min(0).optional(),
    avgConsultMinutes: z.coerce.number().int().min(5).max(120).optional(),
    isActive: z.boolean().optional(),
});

const createScheduleSchema = z
    .object({
        branchId: z.string().uuid(),
        dayOfWeek: z.enum(["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"]),
        startTime: z.string().regex(hhmmRegex, "Use HH:mm format"),
        endTime: z.string().regex(hhmmRegex, "Use HH:mm format"),
        slotDuration: z.coerce.number().int().min(5).max(120).default(15),
        consultationFee: z.coerce.number().min(0).optional(),
        roomNumber: z.string().trim().max(30).optional(),
    })
    .refine((d) => d.endTime > d.startTime, {
        message: "endTime must be after startTime",
        path: ["endTime"],
    });

const createExceptionSchema = z
    .object({
        branchId: z.string().uuid(),
        exceptionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
        type: z.enum(["UNAVAILABLE", "MODIFIED_HOURS", "EMERGENCY_BLOCK"]),
        overrideStartTime: z.string().regex(hhmmRegex, "Use HH:mm format").optional(),
        overrideEndTime: z.string().regex(hhmmRegex, "Use HH:mm format").optional(),
        reason: z.string().trim().max(500).optional(),
    })
    .refine(
        (d) =>
            d.type !== "MODIFIED_HOURS" ||
            (Boolean(d.overrideStartTime) && Boolean(d.overrideEndTime) && d.overrideEndTime! > d.overrideStartTime!),
        {
            message: "MODIFIED_HOURS requires valid overrideStartTime and overrideEndTime (end after start)",
            path: ["overrideStartTime"],
        }
    );

export const doctorValidation = {
    createDoctorSchema,
    updateDoctorSchema,
    createScheduleSchema,
    createExceptionSchema,
};
