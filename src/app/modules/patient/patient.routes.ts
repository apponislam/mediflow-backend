import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import validateRequest from "../../middlewares/validateRequest";
import { patientControllers } from "./patient.controllers";
import { patientValidation } from "./patient.validation";

const router = Router();

// Patient's own profile
router.get("/me", auth, authorize(["PATIENT"]), patientControllers.getMyProfile);

// Search / list unified patients across branches (staff only)
router.get(
    "/",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST", "LAB_TECHNICIAN", "LAB_MANAGER", "ACCOUNTANT"]),
    patientControllers.getPatients
);

// Register walk-in/phone patient
router.post(
    "/",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "RECEPTIONIST"]),
    validateRequest(patientValidation.createPatientSchema),
    patientControllers.createPatient
);

// View / update patient (ownership checked inside service for PATIENT role)
router.get(
    "/:id",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST", "LAB_TECHNICIAN", "LAB_MANAGER", "PATIENT"]),
    patientControllers.getPatientById
);
router.patch(
    "/:id",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "RECEPTIONIST", "PATIENT"]),
    validateRequest(patientValidation.updatePatientSchema),
    patientControllers.updatePatient
);

export const patientRoutes = router;
