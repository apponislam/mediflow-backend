import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import catchAsync from "../../utils/catchAsync";
import config from "../config";
import prisma from "../lib/prisma";
import type { JwtUserPayload } from "../../types/global";

/**
 * Optionally attaches req.user if a valid Bearer access token is present.
 * Never throws when the token is missing, invalid, or expired.
 */
const checkAuth = catchAsync(async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : header?.trim();

    if (!token) {
        return next();
    }

    let decoded: JwtUserPayload;
    try {
        decoded = jwt.verify(token, config.jwt_access_secret) as JwtUserPayload;
    } catch {
        return next();
    }

    if (!decoded?.id) {
        return next();
    }

    const user = await prisma.user.findFirst({
        where: { id: decoded.id, isDeleted: false, status: "ACTIVE" },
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

    if (user && user.role === decoded.role) {
        req.user = user;
    }

    next();
});

export default checkAuth;
