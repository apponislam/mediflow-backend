import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import validateRequest from "../../middlewares/validateRequest";
import { appointmentControllers } from "./appointment.controllers";
import { appointmentValidation } from "./appointment.validation";

const router = Router();

router.post(
    "/",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "RECEPTIONIST", "PATIENT"]),
    validateRequest(appointmentValidation.bookAppointmentSchema),
    appointmentControllers.bookAppointment
);

router.get(
    "/",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST", "PATIENT"]),
    appointmentControllers.getAppointments
);

router.get(
    "/:id",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST", "PATIENT"]),
    appointmentControllers.getAppointmentById
);

router.patch(
    "/:id/cancel",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST", "PATIENT"]),
    validateRequest(appointmentValidation.cancelAppointmentSchema),
    appointmentControllers.cancelAppointment
);

router.post(
    "/:id/reschedule",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "RECEPTIONIST", "PATIENT"]),
    validateRequest(appointmentValidation.rescheduleAppointmentSchema),
    appointmentControllers.rescheduleAppointment
);

router.patch(
    "/:id/check-in",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "RECEPTIONIST"]),
    validateRequest(appointmentValidation.checkInSchema),
    appointmentControllers.checkInAppointment
);

router.patch(
    "/:id/status",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST"]),
    validateRequest(appointmentValidation.updateStatusSchema),
    appointmentControllers.updateStatus
);

router.put(
    "/:id/medical-record",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR"]),
    validateRequest(appointmentValidation.upsertMedicalRecordSchema),
    appointmentControllers.upsertMedicalRecord
);

export const appointmentRoutes = router;
