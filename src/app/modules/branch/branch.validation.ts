import { z } from "zod";

const createBranchSchema = z.object({
    name: z.string().trim().min(2).max(150),
    code: z.preprocess(
        (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
        z.string().trim().min(2).max(20).toUpperCase().optional()
    ),
    address: z.string().trim().min(4).max(300),
    phone: z.string().trim().min(7).max(30).optional(),
    email: z.string().trim().toLowerCase().email().optional(),
});

const updateBranchSchema = z.object({
    name: z.string().trim().min(2).max(150).optional(),
    address: z.string().trim().min(4).max(300).optional(),
    phone: z.string().trim().min(7).max(30).nullable().optional(),
    email: z.string().trim().toLowerCase().email().nullable().optional(),
    isActive: z.boolean().optional(),
});

export const branchValidation = {
    createBranchSchema,
    updateBranchSchema,
};
