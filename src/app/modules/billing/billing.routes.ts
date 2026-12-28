import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import validateRequest from "../../middlewares/validateRequest";
import { billingControllers } from "./billing.controllers";
import { billingValidation } from "./billing.validation";

const router = Router();

// Branch-wise & global financial summary
router.get(
    "/summary",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "ACCOUNTANT"]),
    billingControllers.getFinancialSummary
);

// Invoices
router.post(
    "/invoices",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "ACCOUNTANT", "RECEPTIONIST"]),
    validateRequest(billingValidation.createInvoiceSchema),
    billingControllers.createInvoice
);
router.get(
    "/invoices",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "ACCOUNTANT", "RECEPTIONIST", "PATIENT"]),
    billingControllers.getInvoices
);
router.get(
    "/invoices/:id",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "ACCOUNTANT", "RECEPTIONIST", "PATIENT"]),
    billingControllers.getInvoiceById
);

// Partial & full payments
router.post(
    "/invoices/:id/payments",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "ACCOUNTANT", "RECEPTIONIST"]),
    validateRequest(billingValidation.recordPaymentSchema),
    billingControllers.recordPayment
);

// Refunds (separation of duties: request vs. approve)
router.post(
    "/invoices/:id/refunds",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "ACCOUNTANT", "RECEPTIONIST"]),
    validateRequest(billingValidation.requestRefundSchema),
    billingControllers.requestRefund
);
router.patch(
    "/refunds/:refundId/review",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "ACCOUNTANT"]),
    validateRequest(billingValidation.reviewRefundSchema),
    billingControllers.reviewRefund
);

export const billingRoutes = router;
