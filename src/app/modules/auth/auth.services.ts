import bcrypt from "bcrypt";
import crypto from "crypto";
import httpStatus from "http-status";
import jwt from "jsonwebtoken";
import { z } from "zod";
import ApiError from "../../../errors/ApiError";
import { jwtHelper } from "../../../utils/jwtHelper";
import {
    sendEmailUpdateVerificationEmail,
    sendPasswordResetEmail,
    sendVerificationEmail,
    sendWelcomeEmail,
} from "../../../utils/emailTemplates";
import config from "../../config";
import prisma from "../../lib/prisma";
import { isRefreshTokenRevoked, revokeRefreshToken } from "../../lib/tokenRevocation";
import { auditLogServices } from "../auditLog/auditLog.services";
import type { AuthUser, JwtUserPayload } from "../../../types/global";
import { authValidation } from "./auth.validation";

type RegisterInput = z.infer<typeof authValidation.registerSchema>;
type LoginInput = z.infer<typeof authValidation.loginSchema>;
type UpdateProfileInput = z.infer<typeof authValidation.updateProfileSchema>;
type CreateStaffInput = z.infer<typeof authValidation.createStaffSchema>;

type ActionTokenPayload = {
    id: string;
    email?: string;
    newEmail?: string;
    purpose: "EMAIL_VERIFY" | "PASSWORD_RESET" | "EMAIL_UPDATE";
    pwdTag?: string;
};

const safeUserSelect = {
    id: true,
    name: true,
    email: true,
    phone: true,
    role: true,
    status: true,
    branchId: true,
    isEmailVerified: true,
    lastLogin: true,
    createdAt: true,
    updatedAt: true,
} as const;

const generateUniquePatientCode = async (maxAttempts = 5): Promise<string> => {
    const year = new Date().getFullYear();

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const random = crypto.randomBytes(4).toString("hex").toUpperCase();
        const code = `MF-${year}-${random}`;
        const existing = await prisma.patient.findUnique({
            where: { patientCode: code },
            select: { id: true },
        });
        if (!existing) {
            return code;
        }
    }

    throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Could not generate a unique patient code. Please try again.");
};

const signAuthTokens = (user: Pick<AuthUser, "id" | "email" | "role" | "branchId">) => {
    const payload: JwtUserPayload = {
        id: user.id,
        email: user.email,
        role: user.role,
        branchId: user.branchId,
    };

    const accessToken = jwtHelper.generateToken(payload, config.jwt_access_secret, config.jwt_access_expire);
    const refreshToken = jwtHelper.generateToken(payload, config.jwt_refresh_secret, config.jwt_refresh_expire);

    return { accessToken, refreshToken };
};

const registerUser = async (data: RegisterInput, ipAddress?: string) => {
    const normalizedEmail = data.email.trim().toLowerCase();
    const normalizedPhone = data.phone?.trim() || null;

    const existingEmail = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingEmail) {
        throw new ApiError(httpStatus.CONFLICT, "Email is already registered. Please sign in.");
    }

    if (normalizedPhone) {
        const existingPhone = await prisma.user.findUnique({ where: { phone: normalizedPhone } });
        if (existingPhone) {
            throw new ApiError(httpStatus.CONFLICT, "Phone number is already registered.");
        }
    }

    const hashedPassword = await bcrypt.hash(data.password, config.bcrypt_salt_rounds);

    const patientCode = await generateUniquePatientCode();

    // Public registration always creates a PATIENT account and unified Patient profile atomically.
    const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
            data: {
                name: data.name.trim(),
                email: normalizedEmail,
                phone: normalizedPhone,
                password: hashedPassword,
                role: "PATIENT",
                status: "ACTIVE",
                isEmailVerified: false,
            },
            select: safeUserSelect,
        });

        const patient = await tx.patient.create({
            data: {
                patientCode,
                userId: user.id,
                name: user.name,
                phone: normalizedPhone || "",
                email: user.email,
            },
            select: {
                id: true,
                patientCode: true,
            },
        });

        return { user, patient };
    });

    const verifyToken = jwtHelper.generateToken(
        { id: created.user.id, email: created.user.email, purpose: "EMAIL_VERIFY" } satisfies ActionTokenPayload,
        config.jwt_password_reset_secret,
        "24h"
    );
    const verifyUrl = `${config.client_url}/verify-email?token=${verifyToken}`;
    sendVerificationEmail(created.user.email, created.user.name, verifyUrl, created.patient.patientCode);
    sendWelcomeEmail(created.user.email, created.user.name, created.patient.patientCode);

    await auditLogServices.createAuditLog({
        userId: created.user.id,
        action: "CREATE",
        entity: "User",
        entityId: created.user.id,
        newValues: { email: created.user.email, role: created.user.role, patientCode: created.patient.patientCode },
        reason: "Public patient registration",
        ipAddress,
    });

    const { accessToken, refreshToken } = signAuthTokens(created.user);

    return {
        user: { ...created.user, patient: created.patient },
        accessToken,
        refreshToken,
    };
};

const loginUser = async (data: LoginInput, ipAddress?: string) => {
    const normalizedEmail = data.email.trim().toLowerCase();

    const user = await prisma.user.findFirst({
        where: { email: normalizedEmail, isDeleted: false },
    });

    if (!user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Incorrect email or password.");
    }

    const isPasswordValid = await bcrypt.compare(data.password, user.password);
    if (!isPasswordValid) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Incorrect email or password.");
    }

    if (user.status !== "ACTIVE") {
        throw new ApiError(httpStatus.FORBIDDEN, "Your account is inactive or suspended. Please contact support.");
    }

    const updatedUser = await prisma.user.update({
        where: { id: user.id },
        data: { lastLogin: new Date() },
        select: {
            ...safeUserSelect,
            patient: { select: { id: true, patientCode: true } },
            doctor: { select: { id: true, specialization: true } },
        },
    });

    await auditLogServices.createAuditLog({
        userId: user.id,
        branchId: user.branchId,
        action: "LOGIN",
        entity: "User",
        entityId: user.id,
        reason: "User logged in",
        ipAddress,
    });

    const { accessToken, refreshToken } = signAuthTokens(updatedUser);

    return { user: updatedUser, accessToken, refreshToken };
};

const verifyEmail = async (token: string) => {
    if (!token) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Verification token is required.");
    }

    let decoded: ActionTokenPayload;
    try {
        decoded = jwt.verify(token, config.jwt_password_reset_secret) as ActionTokenPayload;
    } catch {
        throw new ApiError(httpStatus.BAD_REQUEST, "Verification link is invalid or has expired.");
    }

    if (decoded.purpose !== "EMAIL_VERIFY" || !decoded.id) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Invalid verification token.");
    }

    const user = await prisma.user.findFirst({
        where: { id: decoded.id, isDeleted: false },
        select: { id: true, isEmailVerified: true },
    });

    if (!user) {
        throw new ApiError(httpStatus.NOT_FOUND, "User not found.");
    }

    if (user.isEmailVerified) {
        return { message: "Email is already verified." };
    }

    await prisma.user.update({
        where: { id: user.id },
        data: { isEmailVerified: true },
    });

    return { message: "Email verified successfully." };
};

const resendVerificationEmail = async (email: string) => {
    const user = await prisma.user.findFirst({
        where: { email: email.trim().toLowerCase(), isDeleted: false },
        select: { id: true, name: true, email: true, isEmailVerified: true },
    });

    if (!user) {
        throw new ApiError(httpStatus.NOT_FOUND, "User not found.");
    }

    if (user.isEmailVerified) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Email is already verified.");
    }

    const verifyToken = jwtHelper.generateToken(
        { id: user.id, email: user.email, purpose: "EMAIL_VERIFY" } satisfies ActionTokenPayload,
        config.jwt_password_reset_secret,
        "24h"
    );
    const verifyUrl = `${config.client_url}/verify-email?token=${verifyToken}`;
    sendVerificationEmail(user.email, user.name, verifyUrl);

    return { message: "Verification email sent." };
};

const getUserById = async (userId: string) => {
    const user = await prisma.user.findFirst({
        where: { id: userId, isDeleted: false },
        select: {
            ...safeUserSelect,
            branch: { select: { id: true, name: true, code: true } },
            patient: { select: { id: true, patientCode: true, dateOfBirth: true, gender: true, bloodGroup: true } },
            doctor: { select: { id: true, specialization: true, qualification: true, licenseNumber: true, consultationFee: true } },
        },
    });

    if (!user) {
        throw new ApiError(httpStatus.NOT_FOUND, "User not found.");
    }

    return user;
};

const logoutUser = (refreshToken?: string) => {
    if (!refreshToken) return;
    try {
        const decoded = jwt.decode(refreshToken) as { exp?: number } | null;
        revokeRefreshToken(refreshToken, decoded?.exp);
    } catch {
        // Ignore malformed token on logout
    }
};

const refreshAccessToken = async (refreshToken?: string) => {
    if (!refreshToken) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Refresh token is required.");
    }

    if (isRefreshTokenRevoked(refreshToken)) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Refresh token has been revoked. Please login again.");
    }

    let decoded: JwtUserPayload;
    try {
        decoded = jwtHelper.verifyToken(refreshToken, config.jwt_refresh_secret) as JwtUserPayload;
    } catch {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Invalid or expired refresh token.");
    }

    const user = await prisma.user.findFirst({
        where: { id: decoded.id, isDeleted: false, status: "ACTIVE" },
        select: safeUserSelect,
    });

    if (!user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "User not found or inactive.");
    }

    if (user.role !== decoded.role) {
        throw new ApiError(httpStatus.FORBIDDEN, "Role changed. Please login again.");
    }

    const accessToken = jwtHelper.generateToken(
        { id: user.id, email: user.email, role: user.role, branchId: user.branchId } satisfies JwtUserPayload,
        config.jwt_access_secret,
        config.jwt_access_expire
    );

    return { user, accessToken };
};

const requestPasswordReset = async (email: string) => {
    const user = await prisma.user.findFirst({
        where: { email: email.trim().toLowerCase(), isDeleted: false, status: "ACTIVE" },
        select: { id: true, name: true, email: true, password: true },
    });

    // Enumeration-safe: return the same response even if the email does not exist.
    if (!user) {
        return { message: "If an account exists with that email, a password reset link has been sent." };
    }

    // Embedding a suffix of the current password hash makes the token single-use without extra DB columns.
    const resetToken = jwtHelper.generateToken(
        {
            id: user.id,
            email: user.email,
            purpose: "PASSWORD_RESET",
            pwdTag: user.password.slice(-12),
        } satisfies ActionTokenPayload,
        config.jwt_password_reset_secret,
        "15m"
    );
    const resetUrl = `${config.client_url}/reset-password?token=${resetToken}`;
    sendPasswordResetEmail(user.email, user.name, resetUrl);

    return { message: "If an account exists with that email, a password reset link has been sent." };
};

const resetPassword = async (token: string, newPassword: string, ipAddress?: string) => {
    let decoded: ActionTokenPayload;
    try {
        decoded = jwt.verify(token, config.jwt_password_reset_secret) as ActionTokenPayload;
    } catch {
        throw new ApiError(httpStatus.BAD_REQUEST, "The password reset link is invalid or has expired.");
    }

    if (decoded.purpose !== "PASSWORD_RESET" || !decoded.id || !decoded.pwdTag) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Invalid password reset token.");
    }

    const user = await prisma.user.findFirst({
        where: { id: decoded.id, isDeleted: false },
        select: { id: true, branchId: true, password: true },
    });

    if (!user || user.password.slice(-12) !== decoded.pwdTag) {
        throw new ApiError(httpStatus.BAD_REQUEST, "The password reset link has already been used or is invalid.");
    }

    const hashedPassword = await bcrypt.hash(newPassword, config.bcrypt_salt_rounds);

    await prisma.user.update({
        where: { id: user.id },
        data: { password: hashedPassword },
    });

    await auditLogServices.createAuditLog({
        userId: user.id,
        branchId: user.branchId,
        action: "UPDATE",
        entity: "User",
        entityId: user.id,
        reason: "Password reset via email token",
        ipAddress,
    });
};

const updateProfile = async (userId: string, data: UpdateProfileInput, ipAddress?: string) => {
    const existing = await prisma.user.findFirst({
        where: { id: userId, isDeleted: false },
        select: { id: true, name: true, phone: true, branchId: true },
    });

    if (!existing) {
        throw new ApiError(httpStatus.NOT_FOUND, "User not found.");
    }

    if (data.phone && data.phone !== existing.phone) {
        const phoneTaken = await prisma.user.findUnique({ where: { phone: data.phone } });
        if (phoneTaken && phoneTaken.id !== userId) {
            throw new ApiError(httpStatus.CONFLICT, "Phone number is already in use.");
        }
    }

    const updated = await prisma.user.update({
        where: { id: userId },
        data: {
            ...(data.name !== undefined && { name: data.name }),
            ...(data.phone !== undefined && { phone: data.phone }),
        },
        select: safeUserSelect,
    });

    await auditLogServices.createAuditLog({
        userId,
        branchId: existing.branchId,
        action: "UPDATE",
        entity: "User",
        entityId: userId,
        oldValues: { name: existing.name, phone: existing.phone },
        newValues: { name: updated.name, phone: updated.phone },
        reason: "Profile updated",
        ipAddress,
    });

    return updated;
};

const changePassword = async (userId: string, currentPassword: string, newPassword: string, ipAddress?: string) => {
    const user = await prisma.user.findFirst({
        where: { id: userId, isDeleted: false },
        select: { id: true, branchId: true, password: true },
    });

    if (!user) {
        throw new ApiError(httpStatus.NOT_FOUND, "User not found.");
    }

    const isPasswordValid = await bcrypt.compare(currentPassword, user.password);
    if (!isPasswordValid) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Incorrect current password.");
    }

    const hashedPassword = await bcrypt.hash(newPassword, config.bcrypt_salt_rounds);

    await prisma.user.update({
        where: { id: userId },
        data: { password: hashedPassword },
    });

    await auditLogServices.createAuditLog({
        userId,
        branchId: user.branchId,
        action: "UPDATE",
        entity: "User",
        entityId: userId,
        reason: "Password changed via account settings",
        ipAddress,
    });
};

const requestEmailUpdate = async (userId: string, newEmail: string, password: string) => {
    const normalizedEmail = newEmail.trim().toLowerCase();

    const user = await prisma.user.findFirst({
        where: { id: userId, isDeleted: false },
        select: { id: true, name: true, email: true, password: true },
    });

    if (!user) {
        throw new ApiError(httpStatus.NOT_FOUND, "User not found.");
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Incorrect password.");
    }

    if (user.email === normalizedEmail) {
        throw new ApiError(httpStatus.BAD_REQUEST, "New email must be different from your current email.");
    }

    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
        throw new ApiError(httpStatus.CONFLICT, "Email is already registered.");
    }

    const updateToken = jwtHelper.generateToken(
        { id: user.id, newEmail: normalizedEmail, purpose: "EMAIL_UPDATE" } satisfies ActionTokenPayload,
        config.jwt_password_reset_secret,
        "24h"
    );
    const verifyUrl = `${config.client_url}/verify-new-email?token=${updateToken}`;
    sendEmailUpdateVerificationEmail(normalizedEmail, user.name, verifyUrl);
};

const verifyNewEmail = async (token: string, ipAddress?: string) => {
    if (!token) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Verification token is required.");
    }

    let decoded: ActionTokenPayload;
    try {
        decoded = jwt.verify(token, config.jwt_password_reset_secret) as ActionTokenPayload;
    } catch {
        throw new ApiError(httpStatus.BAD_REQUEST, "The email verification link is invalid or has expired.");
    }

    if (decoded.purpose !== "EMAIL_UPDATE" || !decoded.id || !decoded.newEmail) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Invalid email verification token.");
    }

    const user = await prisma.user.findFirst({
        where: { id: decoded.id, isDeleted: false },
        select: { id: true, email: true, branchId: true },
    });

    if (!user) {
        throw new ApiError(httpStatus.NOT_FOUND, "User not found.");
    }

    const updated = await prisma.user.update({
        where: { id: user.id },
        data: { email: decoded.newEmail, isEmailVerified: true },
        select: safeUserSelect,
    });

    await auditLogServices.createAuditLog({
        userId: user.id,
        branchId: user.branchId,
        action: "UPDATE",
        entity: "User",
        entityId: user.id,
        oldValues: { email: user.email },
        newValues: { email: updated.email },
        reason: "Verified email address update",
        ipAddress,
    });

    return updated;
};

const getStaffUsers = async (query: {
    role?: string;
    branchId?: string;
    status?: string;
    search?: string;
    page?: string;
    limit?: string;
}) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where = {
        isDeleted: false,
        role: query.role
            ? (query.role as AuthUser["role"])
            : { not: "PATIENT" as const },
        ...(query.branchId && { branchId: query.branchId }),
        ...(query.status && { status: query.status as AuthUser["status"] }),
        ...(query.search && {
            OR: [
                { name: { contains: query.search, mode: "insensitive" as const } },
                { email: { contains: query.search, mode: "insensitive" as const } },
                { phone: { contains: query.search, mode: "insensitive" as const } },
            ],
        }),
    };

    const [users, total] = await Promise.all([
        prisma.user.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: "desc" },
            select: {
                ...safeUserSelect,
                branch: { select: { id: true, name: true, code: true } },
            },
        }),
        prisma.user.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
        data: users,
        meta: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
    };
};

const createStaffUser = async (data: CreateStaffInput, actor: AuthUser, ipAddress?: string) => {
    if (data.role === "ADMIN" && actor.role !== "SUPER_ADMIN") {
        throw new ApiError(httpStatus.FORBIDDEN, "Only a SUPER_ADMIN can create ADMIN accounts.");
    }

    const hashedPassword = await bcrypt.hash(data.password, config.bcrypt_salt_rounds);

    const created = await prisma.user.create({
        data: {
            name: data.name,
            email: data.email,
            phone: data.phone,
            password: hashedPassword,
            role: data.role,
            status: "ACTIVE",
            branchId: data.branchId,
            isEmailVerified: true,
        },
        select: safeUserSelect,
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: data.branchId ?? actor.branchId,
        action: "CREATE",
        entity: "User",
        entityId: created.id,
        newValues: { email: created.email, role: created.role, branchId: created.branchId },
        reason: "Admin created staff account",
        ipAddress,
    });

    return created;
};

const deleteUser = async (targetUserId: string, actorId?: string, ipAddress?: string, actorRole?: AuthUser["role"]) => {
    const existing = await prisma.user.findFirst({
        where: { id: targetUserId, isDeleted: false },
        select: { id: true, branchId: true, email: true, role: true },
    });

    if (!existing) {
        throw new ApiError(httpStatus.NOT_FOUND, "User not found.");
    }

    if (actorRole === "ADMIN" && (existing.role === "SUPER_ADMIN" || existing.role === "ADMIN")) {
        throw new ApiError(httpStatus.FORBIDDEN, "Admins cannot delete SUPER_ADMIN or ADMIN accounts.");
    }

    const deleted = await prisma.user.update({
        where: { id: targetUserId },
        data: { isDeleted: true, status: "INACTIVE" },
        select: safeUserSelect,
    });

    await auditLogServices.createAuditLog({
        userId: actorId ?? targetUserId,
        branchId: existing.branchId,
        action: "DELETE",
        entity: "User",
        entityId: targetUserId,
        oldValues: { isDeleted: false, status: "ACTIVE" },
        newValues: { isDeleted: true, status: "INACTIVE" },
        reason: actorId && actorId !== targetUserId ? "Soft deleted by admin" : "Account self-deactivated",
        ipAddress,
    });

    return deleted;
};

export const authServices = {
    registerUser,
    loginUser,
    verifyEmail,
    resendVerificationEmail,
    getUserById,
    logoutUser,
    refreshAccessToken,
    requestPasswordReset,
    resetPassword,
    updateProfile,
    changePassword,
    requestEmailUpdate,
    verifyNewEmail,
    getStaffUsers,
    createStaffUser,
    deleteUser,
};
