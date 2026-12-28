import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import validateRequest from "../../middlewares/validateRequest";
import { doctorControllers } from "./doctor.controllers";
import { doctorValidation } from "./doctor.validation";

const router = Router();

// Public doctor discovery & live slot lookup
router.get("/", doctorControllers.getDoctors);
router.get("/:id", doctorControllers.getDoctorById);
router.get("/:id/slots", doctorControllers.getAvailableSlots);

// Admin-only doctor creation/update
router.post("/", auth, authorize(["SUPER_ADMIN", "ADMIN"]), validateRequest(doctorValidation.createDoctorSchema), doctorControllers.createDoctor);
router.patch("/:id", auth, authorize(["SUPER_ADMIN", "ADMIN"]), validateRequest(doctorValidation.updateDoctorSchema), doctorControllers.updateDoctor);

// Schedule & emergency exceptions (doctor manages own; admin manages any)
router.post("/:id/schedules", auth, authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR"]), validateRequest(doctorValidation.createScheduleSchema), doctorControllers.addSchedule);
router.post("/:id/exceptions", auth, authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST"]), validateRequest(doctorValidation.createExceptionSchema), doctorControllers.createScheduleException);

export const doctorRoutes = router;
