import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import { branchServices } from "./branch.services";

const createBranch = catchAsync(async (req: Request, res: Response) => {
    const result = await branchServices.createBranch(req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Branch created successfully.",
        data: result,
    });
});

const getBranches = catchAsync(async (req: Request, res: Response) => {
    const isAdmin = req.user && ["SUPER_ADMIN", "ADMIN"].includes(req.user.role);
    const includeInactive = Boolean(isAdmin && req.query.includeInactive === "true");
    const result = await branchServices.getBranches(includeInactive);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Branches retrieved successfully.",
        data: result,
    });
});

const getBranchById = catchAsync(async (req: Request, res: Response) => {
    const result = await branchServices.getBranchById(req.params.id as string);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Branch retrieved successfully.",
        data: result,
    });
});

const updateBranch = catchAsync(async (req: Request, res: Response) => {
    const result = await branchServices.updateBranch(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Branch updated successfully.",
        data: result,
    });
});

const getBranchSummary = catchAsync(async (req: Request, res: Response) => {
    const result = await branchServices.getBranchSummary(req.params.id as string, req.query.date as string | undefined);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Branch summary retrieved successfully.",
        data: result,
    });
});

export const branchControllers = {
    createBranch,
    getBranches,
    getBranchById,
    updateBranch,
    getBranchSummary,
};
