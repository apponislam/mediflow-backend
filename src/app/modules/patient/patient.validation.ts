import { z } from "zod";

const createPatientSchema = z.object({
    name: z.string().trim().min(2).max(150),
    phone: z.string().trim().min(7).max(30),
    email: z.string().trim().toLowerCase().email().optional(),
    dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format").optional(),
    gender: z.enum(["MALE", "FEMALE", "OTHER"]).optional(),
    bloodGroup: z.string().trim().max(10).optional(),
    allergies: z.string().trim().max(500).optional(),
    address: z.string().trim().max(300).optional(),
    emergencyContact: z.string().trim().max(100).optional(),
});

const updatePatientSchema = createPatientSchema.partial();

export const patientValidation = {
    createPatientSchema,
    updatePatientSchema,
};
