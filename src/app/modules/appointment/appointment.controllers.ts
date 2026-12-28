import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import { appointmentServices } from "./appointment.services";

const bookAppointment = catchAsync(async (req: Request, res: Response) => {
    const result = await appointmentServices.bookAppointment(req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Appointment booked successfully.",
        data: result,
    });
});

const getAppointments = catchAsync(async (req: Request, res: Response) => {
    const result = await appointmentServices.getAppointments(req.query as Record<string, string>, req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Appointments retrieved successfully.",
        data: result.data,
        meta: result.meta,
    });
});

const getAppointmentById = catchAsync(async (req: Request, res: Response) => {
    const result = await appointmentServices.getAppointmentById(req.params.id as string, req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Appointment retrieved successfully.",
        data: result,
    });
});

const cancelAppointment = catchAsync(async (req: Request, res: Response) => {
    const result = await appointmentServices.cancelAppointment(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Appointment cancelled. Slot is now available again.",
        data: result,
    });
});

const rescheduleAppointment = catchAsync(async (req: Request, res: Response) => {
    const result = await appointmentServices.rescheduleAppointment(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Appointment rescheduled successfully.",
        data: result,
    });
});

const checkInAppointment = catchAsync(async (req: Request, res: Response) => {
    const result = await appointmentServices.checkInAppointment(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: `Checked in with Serial #${result.queueEntry.serialNumber}.`,
        data: result,
    });
});

const updateStatus = catchAsync(async (req: Request, res: Response) => {
    const result = await appointmentServices.updateStatus(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Appointment status updated successfully.",
        data: result,
    });
});

const upsertMedicalRecord = catchAsync(async (req: Request, res: Response) => {
    const result = await appointmentServices.upsertMedicalRecord(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Medical record saved successfully.",
        data: result,
    });
});

export const appointmentControllers = {
    bookAppointment,
    getAppointments,
    getAppointmentById,
    cancelAppointment,
    rescheduleAppointment,
    checkInAppointment,
    updateStatus,
    upsertMedicalRecord,
};
