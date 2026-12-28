import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import { auditLogServices } from "./auditLog.services";

const getAuditLogs = catchAsync(async (req: Request, res: Response) => {
    const result = await auditLogServices.getAuditLogs(req.query);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Audit logs retrieved successfully.",
        data: result.data,
        meta: result.meta,
    });
});

const getAuditLogById = catchAsync(async (req: Request, res: Response) => {
    const log = await auditLogServices.getAuditLogById(req.params.id as string);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Audit log retrieved successfully.",
        data: log,
    });
});

export const auditLogControllers = {
    getAuditLogs,
    getAuditLogById,
};
