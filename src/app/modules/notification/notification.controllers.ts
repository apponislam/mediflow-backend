import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import { notificationServices } from "./notification.services";

const getMyNotifications = catchAsync(async (req: Request, res: Response) => {
    const result = await notificationServices.getMyNotifications(req.user!, req.query as Record<string, string>);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Notifications retrieved successfully.",
        data: result.data,
        meta: result.meta,
    });
});

const markAsRead = catchAsync(async (req: Request, res: Response) => {
    const result = await notificationServices.markAsRead(req.params.id as string, req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Notification marked as read.",
        data: result,
    });
});

const markAllAsRead = catchAsync(async (req: Request, res: Response) => {
    const result = await notificationServices.markAllAsRead(req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "All notifications marked as read.",
        data: result,
    });
});

export const notificationControllers = {
    getMyNotifications,
    markAsRead,
    markAllAsRead,
};
