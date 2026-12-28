import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import { billingServices } from "./billing.services";

const createInvoice = catchAsync(async (req: Request, res: Response) => {
    const result = await billingServices.createInvoice(req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Invoice created successfully.",
        data: result,
    });
});

const getInvoices = catchAsync(async (req: Request, res: Response) => {
    const result = await billingServices.getInvoices(req.query as Record<string, string>, req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Invoices retrieved successfully.",
        data: result.data,
        meta: result.meta,
    });
});

const getInvoiceById = catchAsync(async (req: Request, res: Response) => {
    const result = await billingServices.getInvoiceById(req.params.id as string, req.user!);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Invoice retrieved successfully.",
        data: result,
    });
});

const recordPayment = catchAsync(async (req: Request, res: Response) => {
    const result = await billingServices.recordPayment(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Payment recorded successfully.",
        data: result,
    });
});

const requestRefund = catchAsync(async (req: Request, res: Response) => {
    const result = await billingServices.requestRefund(req.params.id as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Refund request submitted successfully.",
        data: result,
    });
});

const reviewRefund = catchAsync(async (req: Request, res: Response) => {
    const result = await billingServices.reviewRefund(req.params.refundId as string, req.body, req.user!, req.ip);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: `Refund ${result.status.toLowerCase()} successfully.`,
        data: result,
    });
});

const getFinancialSummary = catchAsync(async (req: Request, res: Response) => {
    const result = await billingServices.getFinancialSummary(req.query as Record<string, string>);
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Financial summary retrieved successfully.",
        data: result,
    });
});

export const billingControllers = {
    createInvoice,
    getInvoices,
    getInvoiceById,
    recordPayment,
    requestRefund,
    reviewRefund,
    getFinancialSummary,
};
