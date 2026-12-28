import { Router } from "express";
import auth from "../../middlewares/auth";
import { notificationControllers } from "./notification.controllers";

const router = Router();

// Strictly scoped to the logged-in user (ownership enforced in service)
router.get("/", auth, notificationControllers.getMyNotifications);
router.patch("/read-all", auth, notificationControllers.markAllAsRead);
router.patch("/:id/read", auth, notificationControllers.markAsRead);

export const notificationRoutes = router;
