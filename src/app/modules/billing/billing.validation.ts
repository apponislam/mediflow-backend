import { z } from "zod";

const createInvoiceSchema = z.object({
    patientId: z.string().uuid(),
    branchId: z.string().uuid(),
    appointmentId: z.string().uuid().optional(),
    labOrderId: z.string().uuid().optional(),
    discount: z.coerce.number().min(0).default(0),
    discountReason: z.string().trim().max(300).optional(),
    items: z
        .array(
            z.object({
                diagnosticTestId: z.string().uuid().optional(),
                description: z.string().trim().min(2).max(200),
                quantity: z.coerce.number().int().positive().default(1),
                unitPrice: z.coerce.number().min(0),
            })
        )
        .min(1, "Invoice must have at least one line item"),
});

const recordPaymentSchema = z.object({
    amount: z.coerce.number().positive("Payment amount must be greater than 0"),
    method: z.enum(["CASH", "CARD", "MOBILE_BANKING", "BANK_TRANSFER", "ONLINE_GATEWAY"]),
    transactionId: z.string().trim().max(120).optional(),
    idempotencyKey: z.string().trim().max(120).optional(),
    version: z.coerce.number().int().positive().optional(),
});

const requestRefundSchema = z.object({
    paymentId: z.string().uuid().optional(),
    amount: z.coerce.number().positive("Refund amount must be greater than 0"),
    reason: z.string().trim().min(3).max(500),
    idempotencyKey: z.string().trim().max(120).optional(),
});

const reviewRefundSchema = z.object({
    action: z.enum(["APPROVE", "REJECT"]),
});

export const billingValidation = {
    createInvoiceSchema,
    recordPaymentSchema,
    requestRefundSchema,
    reviewRefundSchema,
};
