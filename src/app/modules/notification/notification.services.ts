import httpStatus from "http-status";
import ApiError from "../../../errors/ApiError";
import type { AuthUser } from "../../../types/global";
import prisma from "../../lib/prisma";

const getMyNotifications = async (actor: AuthUser, query: { unreadOnly?: string; page?: string; limit?: string }) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where = {
        userId: actor.id,
        ...(query.unreadOnly === "true" && { isRead: false }),
    };

    const [items, total, unreadCount] = await Promise.all([
        prisma.notification.findMany({ where, skip, take: limit, orderBy: { createdAt: "desc" } }),
        prisma.notification.count({ where }),
        prisma.notification.count({ where: { userId: actor.id, isRead: false } }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
        data: items,
        meta: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1, unreadCount },
    };
};

const markAsRead = async (id: string, actor: AuthUser) => {
    const notification = await prisma.notification.findUnique({ where: { id } });
    if (!notification) throw new ApiError(httpStatus.NOT_FOUND, "Notification not found.");
    if (notification.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You can only update your own notifications.");
    }

    return prisma.notification.update({
        where: { id },
        data: { isRead: true, readAt: new Date() },
    });
};

const markAllAsRead = async (actor: AuthUser) => {
    const result = await prisma.notification.updateMany({
        where: { userId: actor.id, isRead: false },
        data: { isRead: true, readAt: new Date() },
    });

    return { updatedCount: result.count };
};

export const notificationServices = {
    getMyNotifications,
    markAsRead,
    markAllAsRead,
};
