import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import { patientServices } from "./patient.services";

const createPatient = catchAsync(async (req: Request, res: Response) => {
    const result = await patientServices.createPatient(req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Patient registered successfully.",
        data: result,
    });
});

const getPatients = catchAsync(async (req: Request, res: Response) => {
    const result = await patientServices.getPatients(req.query as Record<string, string>);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Patients retrieved successfully.",
        data: result.data,
        meta: result.meta,
    });
});

const getMyProfile = catchAsync(async (req: Request, res: Response) => {
    const result = await patientServices.getMyProfile(req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Patient profile retrieved successfully.",
        data: result,
    });
});

const getPatientById = catchAsync(async (req: Request, res: Response) => {
    const result = await patientServices.getPatientById(req.params.id as string, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Patient retrieved successfully.",
        data: result,
    });
});

const updatePatient = catchAsync(async (req: Request, res: Response) => {
    const result = await patientServices.updatePatient(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Patient updated successfully.",
        data: result,
    });
});

export const patientControllers = {
    createPatient,
    getPatients,
    getMyProfile,
    getPatientById,
    updatePatient,
};
