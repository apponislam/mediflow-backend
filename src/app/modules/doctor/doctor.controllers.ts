import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import { doctorServices } from "./doctor.services";

const createDoctor = catchAsync(async (req: Request, res: Response) => {
    const result = await doctorServices.createDoctor(req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Doctor created successfully.",
        data: result,
    });
});

const getDoctors = catchAsync(async (req: Request, res: Response) => {
    const result = await doctorServices.getDoctors(req.query as Record<string, string>);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Doctors retrieved successfully.",
        data: result,
    });
});

const getDoctorById = catchAsync(async (req: Request, res: Response) => {
    const result = await doctorServices.getDoctorById(req.params.id as string);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Doctor retrieved successfully.",
        data: result,
    });
});

const updateDoctor = catchAsync(async (req: Request, res: Response) => {
    const result = await doctorServices.updateDoctor(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Doctor updated successfully.",
        data: result,
    });
});

const addSchedule = catchAsync(async (req: Request, res: Response) => {
    const result = await doctorServices.addSchedule(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Doctor schedule added successfully.",
        data: result,
    });
});

const createScheduleException = catchAsync(async (req: Request, res: Response) => {
    const result = await doctorServices.createScheduleException(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: `Schedule exception saved. ${result.notifiedPatients} affected patient(s) notified.`,
        data: result,
    });
});

const getAvailableSlots = catchAsync(async (req: Request, res: Response) => {
    const result = await doctorServices.getAvailableSlots(
        req.params.id as string,
        req.query.branchId as string,
        req.query.date as string
    );
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Available slots retrieved successfully.",
        data: result,
    });
});

export const doctorControllers = {
    createDoctor,
    getDoctors,
    getDoctorById,
    updateDoctor,
    addSchedule,
    createScheduleException,
    getAvailableSlots,
};
