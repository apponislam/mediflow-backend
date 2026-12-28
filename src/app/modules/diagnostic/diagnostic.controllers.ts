import { Request, Response } from "express";
import httpStatus from "http-status";
import ApiError from "../../../errors/ApiError";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import { diagnosticServices } from "./diagnostic.services";

const createTest = catchAsync(async (req: Request, res: Response) => {
    const result = await diagnosticServices.createTest(req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Diagnostic test created successfully.",
        data: result,
    });
});

const getTests = catchAsync(async (req: Request, res: Response) => {
    const result = await diagnosticServices.getTests(req.query as Record<string, string>);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Diagnostic tests retrieved successfully.",
        data: result,
    });
});

const createLabOrder = catchAsync(async (req: Request, res: Response) => {
    const result = await diagnosticServices.createLabOrder(req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Lab order created successfully.",
        data: result,
    });
});

const getLabOrderById = catchAsync(async (req: Request, res: Response) => {
    const result = await diagnosticServices.getLabOrderById(req.params.orderId as string, req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Lab order retrieved successfully.",
        data: result,
    });
});

const createSample = catchAsync(async (req: Request, res: Response) => {
    const result = await diagnosticServices.createSample(req.params.orderId as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Sample collected and linked successfully.",
        data: result,
    });
});

const updateSampleStatus = catchAsync(async (req: Request, res: Response) => {
    const result = await diagnosticServices.updateSampleStatus(req.params.sampleId as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Sample status updated successfully.",
        data: result,
    });
});

const upsertReport = catchAsync(async (req: Request, res: Response) => {
    const result = await diagnosticServices.upsertReport(req.params.itemId as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Diagnostic report saved successfully.",
        data: result,
    });
});

const uploadReportFile = catchAsync(async (req: Request, res: Response) => {
    if (!req.file) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Please attach a report file using the 'file' field.");
    }

    const result = await diagnosticServices.attachReportFile(req.params.reportId as string, req.file.filename, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Report file uploaded successfully.",
        data: result,
    });
});

const reviewReport = catchAsync(async (req: Request, res: Response) => {
    const result = await diagnosticServices.reviewReport(req.params.reportId as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Report review recorded successfully.",
        data: result,
    });
});

const downloadReportFile = catchAsync(async (req: Request, res: Response) => {
    const { filePath, downloadName } = await diagnosticServices.getReportFileForDownload(req.params.reportId as string, req.user!, req.ip);
    res.download(filePath, downloadName);
});

const getMyReports = catchAsync(async (req: Request, res: Response) => {
    const result = await diagnosticServices.getMyReports(req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Reports retrieved successfully.",
        data: result,
    });
});

export const diagnosticControllers = {
    createTest,
    getTests,
    createLabOrder,
    getLabOrderById,
    createSample,
    updateSampleStatus,
    upsertReport,
    uploadReportFile,
    reviewReport,
    downloadReportFile,
    getMyReports,
};
