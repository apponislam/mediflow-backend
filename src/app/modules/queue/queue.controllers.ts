import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import { queueServices } from "./queue.services";

const getLiveQueue = catchAsync(async (req: Request, res: Response) => {
    const result = await queueServices.getLiveQueue(
        req.query.branchId as string,
        req.query.doctorId as string,
        req.query.date as string | undefined,
        req.user
    );
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Live queue retrieved successfully.",
        data: result,
    });
});

const getMyQueueStatus = catchAsync(async (req: Request, res: Response) => {
    const result = await queueServices.getMyQueueStatus(req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: result ? "Current queue status retrieved." : "You are not currently in an active queue.",
        data: result,
    });
});

const updateQueueEntryStatus = catchAsync(async (req: Request, res: Response) => {
    const result = await queueServices.updateQueueEntryStatus(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Queue status updated successfully.",
        data: result,
    });
});

export const queueControllers = {
    getLiveQueue,
    getMyQueueStatus,
    updateQueueEntryStatus,
};
