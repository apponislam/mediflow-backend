import crypto from "crypto";
import httpStatus from "http-status";
import { z } from "zod";
import type { Prisma } from "../../../generated/prisma/client";
import ApiError from "../../../errors/ApiError";
import type { AuthUser } from "../../../types/global";
import { sendPaymentReceiptEmail } from "../../../utils/emailTemplates";
import prisma from "../../lib/prisma";
import { ensureBranchAccess } from "../../lib/branchAccess";
import { auditLogServices } from "../auditLog/auditLog.services";
import { billingValidation } from "./billing.validation";

type CreateInvoiceInput = z.infer<typeof billingValidation.createInvoiceSchema>;
type RecordPaymentInput = z.infer<typeof billingValidation.recordPaymentSchema>;
type RequestRefundInput = z.infer<typeof billingValidation.requestRefundSchema>;
type ReviewRefundInput = z.infer<typeof billingValidation.reviewRefundSchema>;

const roundMoney = (val: number) => Math.round(val * 100) / 100;

const generateCode = (prefix: string) => {
    const year = new Date().getFullYear();
    return `${prefix}-${year}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
};

const createInvoice = async (data: CreateInvoiceInput, actor: AuthUser, ipAddress?: string) => {
    const [patient, branch] = await Promise.all([
        prisma.patient.findFirst({ where: { id: data.patientId, isDeleted: false }, select: { id: true } }),
        prisma.branch.findFirst({ where: { id: data.branchId, isActive: true }, select: { id: true } }),
    ]);

    if (!patient) throw new ApiError(httpStatus.NOT_FOUND, "Patient not found.");
    if (!branch) throw new ApiError(httpStatus.NOT_FOUND, "Branch not found.");

    const computedItems = data.items.map((item) => {
        const total = roundMoney(item.quantity * item.unitPrice);
        return { ...item, total };
    });

    const subtotal = roundMoney(computedItems.reduce((sum, item) => sum + item.total, 0));
    if (data.discount > subtotal) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Discount cannot exceed invoice subtotal.");
    }
    const total = roundMoney(subtotal - data.discount);

    const invoice = await prisma.invoice.create({
        data: {
            invoiceNumber: generateCode("INV"),
            patientId: data.patientId,
            branchId: data.branchId,
            appointmentId: data.appointmentId,
            labOrderId: data.labOrderId,
            subtotal,
            discount: roundMoney(data.discount),
            discountReason: data.discountReason,
            total,
            paidAmount: 0,
            refundedAmount: 0,
            dueAmount: total,
            status: total === 0 ? "PAID" : "UNPAID",
            createdById: actor.id,
            items: { create: computedItems },
        },
        include: {
            items: true,
            patient: { select: { id: true, patientCode: true, name: true } },
            branch: { select: { id: true, name: true, code: true } },
        },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: data.branchId,
        action: "CREATE",
        entity: "Invoice",
        entityId: invoice.id,
        newValues: { invoiceNumber: invoice.invoiceNumber, total: total.toFixed(2), discount: data.discount.toFixed(2) },
        ipAddress,
    });

    return invoice;
};

const getInvoices = async (query: { branchId?: string; status?: string; patientId?: string; page?: string; limit?: string }, actor: AuthUser) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.InvoiceWhereInput = {
        ...(query.branchId && { branchId: query.branchId }),
        ...(query.status && { status: query.status as Prisma.EnumInvoiceStatusFilter }),
        ...(query.patientId && { patientId: query.patientId }),
    };

    if (actor.role === "PATIENT") {
        where.patient = { userId: actor.id };
    }

    const [invoices, total] = await Promise.all([
        prisma.invoice.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: "desc" },
            include: {
                patient: { select: { id: true, patientCode: true, name: true, phone: true } },
                branch: { select: { id: true, name: true, code: true } },
                payments: { select: { id: true, paymentNumber: true, amount: true, method: true, status: true, paidAt: true } },
            },
        }),
        prisma.invoice.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
        data: invoices,
        meta: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
    };
};

const getInvoiceById = async (id: string, actor: AuthUser) => {
    const invoice = await prisma.invoice.findUnique({
        where: { id },
        include: {
            patient: { select: { id: true, patientCode: true, name: true, phone: true, email: true, userId: true } },
            branch: { select: { id: true, name: true, code: true } },
            items: true,
            payments: { orderBy: { createdAt: "desc" } },
            refunds: { orderBy: { createdAt: "desc" } },
        },
    });

    if (!invoice) throw new ApiError(httpStatus.NOT_FOUND, "Invoice not found.");

    if (actor.role === "PATIENT" && invoice.patient.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You are not authorized to view this invoice.");
    }
    ensureBranchAccess(actor, invoice.branchId);

    return invoice;
};

const recordPayment = async (invoiceId: string, data: RecordPaymentInput, actor: AuthUser, ipAddress?: string) => {
    const result = await prisma.$transaction(async (tx) => {
        const invoice = await tx.invoice.findUnique({
            where: { id: invoiceId },
            include: { patient: { select: { id: true, name: true, email: true, userId: true } } },
        });

        if (!invoice) throw new ApiError(httpStatus.NOT_FOUND, "Invoice not found.");
        ensureBranchAccess(actor, invoice.branchId);
        if (invoice.status === "CANCELLED") throw new ApiError(httpStatus.CONFLICT, "Cannot accept payment on a cancelled invoice.");
        if (data.version !== undefined && invoice.version !== data.version) {
            throw new ApiError(httpStatus.CONFLICT, "Invoice was updated by another user. Please refresh and try again.");
        }

        const due = Number(invoice.dueAmount);
        if (due <= 0) throw new ApiError(httpStatus.CONFLICT, "Invoice is already fully paid.");
        if (roundMoney(data.amount) > due) {
            throw new ApiError(httpStatus.BAD_REQUEST, `Payment exceeds remaining due amount (${due.toFixed(2)}).`);
        }

        const payment = await tx.payment.create({
            data: {
                paymentNumber: generateCode("PAY"),
                invoiceId,
                branchId: invoice.branchId,
                amount: roundMoney(data.amount),
                method: data.method,
                status: "COMPLETED",
                transactionId: data.transactionId,
                idempotencyKey: data.idempotencyKey,
                receivedById: actor.id,
                paidAt: new Date(),
            },
        });

        const newPaid = roundMoney(Number(invoice.paidAmount) + roundMoney(data.amount));
        const newDue = roundMoney(Math.max(0, Number(invoice.total) - newPaid));
        const newStatus = newDue === 0 ? "PAID" : "PARTIALLY_PAID";

        const updatedInvoice = await tx.invoice.update({
            where: { id: invoiceId },
            data: {
                paidAmount: newPaid,
                dueAmount: newDue,
                status: newStatus,
                version: { increment: 1 },
            },
        });

        await tx.notification.create({
            data: {
                userId: invoice.patient.userId,
                patientId: invoice.patient.id,
                channel: "IN_APP",
                type: "PAYMENT_RECEIVED",
                title: "Payment Received",
                message: `Payment ${payment.paymentNumber} of ${roundMoney(data.amount).toFixed(2)} received for invoice ${invoice.invoiceNumber}. Remaining due: ${newDue.toFixed(2)}.`,
                dedupeKey: `payment:${payment.id}`,
            },
        });

        return { payment, invoice: updatedInvoice, patient: invoice.patient };
    });

    if (result.patient.email) {
        sendPaymentReceiptEmail(result.patient.email, result.patient.name, {
            invoiceNumber: result.invoice.invoiceNumber,
            paymentNumber: result.payment.paymentNumber,
            amountPaid: result.payment.amount.toString(),
            dueAmount: result.invoice.dueAmount.toString(),
            method: result.payment.method,
        });
    }

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: result.invoice.branchId,
        action: "PAYMENT",
        entity: "Payment",
        entityId: result.payment.id,
        newValues: {
            invoiceId,
            amount: result.payment.amount.toString(),
            method: result.payment.method,
            newDueAmount: result.invoice.dueAmount.toString(),
        },
        ipAddress,
    });

    return { payment: result.payment, invoice: result.invoice };
};

const requestRefund = async (invoiceId: string, data: RequestRefundInput, actor: AuthUser, ipAddress?: string) => {
    const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new ApiError(httpStatus.NOT_FOUND, "Invoice not found.");
    ensureBranchAccess(actor, invoice.branchId);

    const maxRefundable = roundMoney(Number(invoice.paidAmount) - Number(invoice.refundedAmount));
    if (roundMoney(data.amount) > maxRefundable) {
        throw new ApiError(httpStatus.BAD_REQUEST, `Refund exceeds refundable balance (${maxRefundable.toFixed(2)}).`);
    }

    const refund = await prisma.refund.create({
        data: {
            refundNumber: generateCode("RFD"),
            invoiceId,
            paymentId: data.paymentId,
            branchId: invoice.branchId,
            amount: roundMoney(data.amount),
            reason: data.reason,
            status: "REQUESTED",
            idempotencyKey: data.idempotencyKey,
            requestedById: actor.id,
        },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: invoice.branchId,
        action: "REFUND",
        entity: "Refund",
        entityId: refund.id,
        newValues: { invoiceId, amount: refund.amount.toString(), status: "REQUESTED" },
        reason: data.reason,
        ipAddress,
    });

    return refund;
};

const reviewRefund = async (refundId: string, data: ReviewRefundInput, actor: AuthUser, ipAddress?: string) => {
    const refund = await prisma.refund.findUnique({
        where: { id: refundId },
        include: { invoice: { include: { patient: { select: { id: true, userId: true } } } } },
    });

    if (!refund) throw new ApiError(httpStatus.NOT_FOUND, "Refund not found.");
    ensureBranchAccess(actor, refund.branchId);
    if (refund.status !== "REQUESTED") {
        throw new ApiError(httpStatus.CONFLICT, `Refund has already been ${refund.status.toLowerCase()}.`);
    }

    // Separation of duties: requester cannot approve their own refund (except SUPER_ADMIN)
    if (data.action === "APPROVE" && refund.requestedById === actor.id && actor.role !== "SUPER_ADMIN") {
        throw new ApiError(httpStatus.FORBIDDEN, "You cannot approve a refund request that you submitted.");
    }

    const updated = await prisma.$transaction(async (tx) => {
        if (data.action === "REJECT") {
            return tx.refund.update({
                where: { id: refundId },
                data: { status: "REJECTED", approvedById: actor.id },
            });
        }

        const maxRefundable = roundMoney(Number(refund.invoice.paidAmount) - Number(refund.invoice.refundedAmount));
        const refundAmt = Number(refund.amount);
        if (refundAmt > maxRefundable) {
            throw new ApiError(httpStatus.CONFLICT, `Refund exceeds remaining refundable balance (${maxRefundable.toFixed(2)}).`);
        }

        const newRefunded = roundMoney(Number(refund.invoice.refundedAmount) + refundAmt);
        const newStatus = newRefunded >= Number(refund.invoice.paidAmount) ? "REFUNDED" : "PARTIALLY_REFUNDED";

        await tx.invoice.update({
            where: { id: refund.invoiceId },
            data: { refundedAmount: newRefunded, status: newStatus, version: { increment: 1 } },
        });

        await tx.notification.create({
            data: {
                userId: refund.invoice.patient.userId,
                patientId: refund.invoice.patient.id,
                channel: "IN_APP",
                type: "REFUND_PROCESSED",
                title: "Refund Processed",
                message: `Refund ${refund.refundNumber} of ${refundAmt.toFixed(2)} has been processed for invoice ${refund.invoice.invoiceNumber}.`,
                dedupeKey: `refund:${refund.id}`,
            },
        });

        return tx.refund.update({
            where: { id: refundId },
            data: { status: "PROCESSED", approvedById: actor.id, processedAt: new Date() },
        });
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: refund.branchId,
        action: data.action === "APPROVE" ? "APPROVE" : "REJECT",
        entity: "Refund",
        entityId: refundId,
        oldValues: { status: refund.status },
        newValues: { status: updated.status },
        ipAddress,
    });

    return updated;
};

const getFinancialSummary = async (query: { branchId?: string; from?: string; to?: string }) => {
    const dateFilter =
        query.from || query.to
            ? {
                  ...(query.from && { gte: new Date(query.from) }),
                  ...(query.to && { lte: new Date(query.to) }),
              }
            : undefined;

    const [invoices, payments, refunds, outstanding] = await Promise.all([
        prisma.invoice.aggregate({
            where: {
                ...(query.branchId && { branchId: query.branchId }),
                ...(dateFilter && { createdAt: dateFilter }),
                status: { not: "CANCELLED" },
            },
            _sum: { subtotal: true, discount: true, total: true },
            _count: { id: true },
        }),
        prisma.payment.aggregate({
            where: {
                ...(query.branchId && { branchId: query.branchId }),
                ...(dateFilter && { paidAt: dateFilter }),
                status: "COMPLETED",
            },
            _sum: { amount: true },
            _count: { id: true },
        }),
        prisma.refund.aggregate({
            where: {
                ...(query.branchId && { branchId: query.branchId }),
                ...(dateFilter && { processedAt: dateFilter }),
                status: "PROCESSED",
            },
            _sum: { amount: true },
            _count: { id: true },
        }),
        prisma.invoice.aggregate({
            where: {
                ...(query.branchId && { branchId: query.branchId }),
                status: { in: ["UNPAID", "PARTIALLY_PAID"] },
            },
            _sum: { dueAmount: true },
        }),
    ]);

    const totalCollected = Number(payments._sum.amount ?? 0);
    const totalRefunded = Number(refunds._sum.amount ?? 0);

    return {
        invoiceCount: invoices._count.id,
        grossBilled: (invoices._sum.subtotal ?? 0).toString(),
        totalDiscounts: (invoices._sum.discount ?? 0).toString(),
        netBilled: (invoices._sum.total ?? 0).toString(),
        paymentCount: payments._count.id,
        totalCollected: totalCollected.toFixed(2),
        refundCount: refunds._count.id,
        totalRefunded: totalRefunded.toFixed(2),
        netRevenue: roundMoney(totalCollected - totalRefunded).toFixed(2),
        outstandingBalance: (outstanding._sum.dueAmount ?? 0).toString(),
    };
};

export const billingServices = {
    createInvoice,
    getInvoices,
    getInvoiceById,
    recordPayment,
    requestRefund,
    reviewRefund,
    getFinancialSummary,
};
