import { z } from "zod";

const createTestSchema = z.object({
    code: z.preprocess(
        (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
        z.string().trim().min(2).max(30).toUpperCase().optional()
    ),
    name: z.string().trim().min(2).max(150),
    category: z.string().trim().max(100).optional(),
    sampleType: z.string().trim().max(80).optional(),
    description: z.string().trim().max(500).optional(),
    price: z.coerce.number().positive("Price must be greater than 0"),
    turnaroundHours: z.coerce.number().int().positive().max(720).default(24),
    referenceRanges: z.record(z.string(), z.unknown()).optional(),
});

const createOrderSchema = z.object({
    patientId: z.string().uuid(),
    branchId: z.string().uuid(),
    doctorId: z.string().uuid().optional(),
    priority: z.enum(["ROUTINE", "URGENT", "STAT"]).default("ROUTINE"),
    notes: z.string().trim().max(500).optional(),
    testIds: z.array(z.string().uuid()).min(1, "Select at least one diagnostic test"),
});

const createSampleSchema = z.object({
    sampleType: z.string().trim().min(2).max(80),
    orderItemIds: z.array(z.string().uuid()).min(1, "Link at least one order item to the sample"),
});

const updateSampleStatusSchema = z.object({
    status: z.enum(["COLLECTED", "RECEIVED", "PROCESSING", "STORED", "REJECTED"]),
    rejectionReason: z.string().trim().max(300).optional(),
});

const upsertReportSchema = z.object({
    result: z.record(z.string(), z.unknown()).optional(),
    remarks: z.string().trim().max(1000).optional(),
    isAbnormal: z.boolean().default(false),
    isCritical: z.boolean().default(false),
    submitForApproval: z.boolean().default(true),
});

const reviewReportSchema = z.object({
    action: z.enum(["APPROVE", "REVISION_REQUESTED", "REJECT"]),
    rejectionReason: z.string().trim().max(500).optional(),
    version: z.coerce.number().int().positive().optional(),
});

export const diagnosticValidation = {
    createTestSchema,
    createOrderSchema,
    createSampleSchema,
    updateSampleStatusSchema,
    upsertReportSchema,
    reviewReportSchema,
};
