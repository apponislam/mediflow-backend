import { z } from "zod";

const registerSchema = z.object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
    email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    phone: z.string().trim().min(7, "Phone number is too short").max(30).optional(),
});

const loginSchema = z.object({
    email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
    password: z.string().min(1, "Password is required"),
});

const refreshTokenSchema = z.object({
    refreshToken: z.string().min(1).optional(),
});

const emailOnlySchema = z.object({
    email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
});

const verifyEmailSchema = z.object({
    token: z.string().min(1, "Verification token is required"),
});

const resetPasswordSchema = z.object({
    token: z.string().min(1, "Reset token is required"),
    newPassword: z.string().min(8, "New password must be at least 8 characters").max(128),
});

const updateProfileSchema = z.object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(120).optional(),
    phone: z.string().trim().min(7, "Phone number is too short").max(30).nullable().optional(),
});

const changePasswordSchema = z.object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: z.string().min(8, "New password must be at least 8 characters").max(128),
});

const updateEmailSchema = z.object({
    email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
    password: z.string().min(1, "Password is required"),
});

const resendEmailUpdateSchema = z.object({
    email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
    password: z.string().min(1, "Password is required"),
});

const createStaffSchema = z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    phone: z.string().trim().min(7).max(30).optional(),
    role: z.enum(["ADMIN", "RECEPTIONIST", "LAB_TECHNICIAN", "LAB_MANAGER", "ACCOUNTANT"]),
    branchId: z.string().uuid().optional(),
});

export const authValidation = {
    registerSchema,
    loginSchema,
    refreshTokenSchema,
    emailOnlySchema,
    verifyEmailSchema,
    resetPasswordSchema,
    updateProfileSchema,
    changePasswordSchema,
    updateEmailSchema,
    resendEmailUpdateSchema,
    createStaffSchema,
};
