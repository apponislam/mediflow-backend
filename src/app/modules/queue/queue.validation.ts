import { z } from "zod";

const updateQueueStatusSchema = z.object({
    status: z.enum(["CALLED", "IN_PROGRESS", "SKIPPED", "COMPLETED", "LEFT_QUEUE", "WAITING"]),
});

export const queueValidation = {
    updateQueueStatusSchema,
};
