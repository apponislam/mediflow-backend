import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import { dashboardServices } from "./dashboard.services";

const getOverview = catchAsync(async (req: Request, res: Response) => {
    const result = await dashboardServices.getOverview(req.query as { branchId?: string; date?: string }, req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Dashboard overview retrieved successfully.",
        data: result,
    });
});

export const dashboardControllers = {
    getOverview,
};
