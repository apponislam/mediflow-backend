import { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import ApiError from "../../errors/ApiError";
import type { UserRole } from "../../generated/prisma/client";

const authorize = (allowedRoles: UserRole[]) => {
    return (req: Request, _res: Response, next: NextFunction) => {
        if (!req.user) {
            return next(new ApiError(httpStatus.UNAUTHORIZED, "You must be logged in to access this resource."));
        }

        if (!allowedRoles.includes(req.user.role)) {
            return next(new ApiError(httpStatus.FORBIDDEN, "You are not authorized to access this resource."));
        }

        next();
    };
};

export default authorize;
