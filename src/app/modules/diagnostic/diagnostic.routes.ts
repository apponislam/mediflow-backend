import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import { uploadReport } from "../../middlewares/upload";
import validateRequest from "../../middlewares/validateRequest";
import { diagnosticControllers } from "./diagnostic.controllers";
import { diagnosticValidation } from "./diagnostic.validation";

const router = Router();

// Diagnostic test catalog
router.get("/tests", diagnosticControllers.getTests);
router.post("/tests", auth, authorize(["SUPER_ADMIN", "ADMIN", "LAB_MANAGER"]), validateRequest(diagnosticValidation.createTestSchema), diagnosticControllers.createTest);

// Patient self-service report history
router.get("/my-reports", auth, authorize(["PATIENT"]), diagnosticControllers.getMyReports);

// Lab orders
router.post("/orders", auth, authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST", "LAB_TECHNICIAN", "LAB_MANAGER"]), validateRequest(diagnosticValidation.createOrderSchema), diagnosticControllers.createLabOrder);
router.get(
    "/orders/:orderId",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST", "LAB_TECHNICIAN", "LAB_MANAGER", "PATIENT"]),
    diagnosticControllers.getLabOrderById
);

// Sample tracking
router.post("/orders/:orderId/samples", auth, authorize(["SUPER_ADMIN", "ADMIN", "LAB_TECHNICIAN", "LAB_MANAGER"]), validateRequest(diagnosticValidation.createSampleSchema), diagnosticControllers.createSample);
router.patch("/samples/:sampleId/status", auth, authorize(["SUPER_ADMIN", "ADMIN", "LAB_TECHNICIAN", "LAB_MANAGER"]), validateRequest(diagnosticValidation.updateSampleStatusSchema), diagnosticControllers.updateSampleStatus);

// Diagnostic reports: result entry, private file upload, approval & secure download
router.put("/order-items/:itemId/report", auth, authorize(["SUPER_ADMIN", "ADMIN", "LAB_TECHNICIAN", "LAB_MANAGER"]), validateRequest(diagnosticValidation.upsertReportSchema), diagnosticControllers.upsertReport);
router.post("/reports/:reportId/file", auth, authorize(["SUPER_ADMIN", "ADMIN", "LAB_TECHNICIAN", "LAB_MANAGER"]), uploadReport.single("file"), diagnosticControllers.uploadReportFile);
router.patch("/reports/:reportId/review", auth, authorize(["SUPER_ADMIN", "ADMIN", "LAB_MANAGER"]), validateRequest(diagnosticValidation.reviewReportSchema), diagnosticControllers.reviewReport);
router.get("/reports/:reportId/download", auth, authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "LAB_TECHNICIAN", "LAB_MANAGER", "PATIENT"]), diagnosticControllers.downloadReportFile);

export const diagnosticRoutes = router;
