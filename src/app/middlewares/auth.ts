import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import httpStatus from "http-status";
import catchAsync from "../../utils/catchAsync";
import config from "../config";
import prisma from "../lib/prisma";
import ApiError from "../../errors/ApiError";
import type { JwtUserPayload } from "../../types/global";

const extractToken = (req: Request): string | undefined => {
    const header = req.headers.authorization;
    if (header?.startsWith("Bearer ")) {
        return header.slice(7).trim();
    }
    if (header) {
        return header.trim();
    }
    return undefined;
};

const auth = catchAsync(async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractToken(req);

    if (!token) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication failed: No token provided.");
    }

    let decoded: JwtUserPayload;
    try {
        decoded = jwt.verify(token, config.jwt_access_secret) as JwtUserPayload;
    } catch (err: any) {
        if (err?.name === "TokenExpiredError") {
            throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication failed: Token expired.");
        }
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication failed: Invalid token.");
    }

    if (!decoded?.id) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication failed: Invalid token payload.");
    }

    const user = await prisma.user.findFirst({
        where: { id: decoded.id, isDeleted: false },
        select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
            status: true,
            branchId: true,
            isEmailVerified: true,
        },
    });

    if (!user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication failed: User not found.");
    }

    if (user.status !== "ACTIVE") {
        throw new ApiError(httpStatus.FORBIDDEN, "Authentication failed: Your account is not active.");
    }

    if (user.role !== decoded.role) {
        throw new ApiError(httpStatus.FORBIDDEN, "Authentication failed: Role mismatch. Please login again.");
    }

    req.user = user;
    next();
});

export default auth;
