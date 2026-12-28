import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import checkAuth from "../../middlewares/checkAuth";
import validateRequest from "../../middlewares/validateRequest";
import { queueControllers } from "./queue.controllers";
import { queueValidation } from "./queue.validation";

const router = Router();

// Waiting-room / live serial board (hides patient names unless authenticated staff or owning patient)
router.get("/live", checkAuth, queueControllers.getLiveQueue);

// Patient's own current serial, patients ahead & estimated wait time
router.get("/me", auth, authorize(["PATIENT"]), queueControllers.getMyQueueStatus);

// Advance / skip / complete queue entries
router.patch(
    "/:id/status",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST"]),
    validateRequest(queueValidation.updateQueueStatusSchema),
    queueControllers.updateQueueEntryStatus
);

export const queueRoutes = router;
