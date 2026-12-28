import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import { dashboardControllers } from "./dashboard.controllers";

const router = Router();

router.get(
    "/overview",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "ACCOUNTANT"]),
    dashboardControllers.getOverview
);

export const dashboardRoutes = router;
