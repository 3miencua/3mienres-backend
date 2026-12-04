const EmailOutbox = require("../models/email-outbox.model");

/** Exponential Backoff: lần 1 -> +1 phút, lần 2 -> +5 phút, từ lần 3 -> +15 phút. */
const computeNextRetry = (attempts, now = new Date()) => {
    const minutes = attempts <= 1 ? 1 : attempts === 2 ? 5 : 15;
    return new Date(now.getTime() + minutes * 60 * 1000);
};

/** Đưa email vào Outbox (Idempotent theo idempotencyKey). */
const enqueueEmail = async ({ to, subject, html, template = "GENERIC", priority = 2, idempotencyKey }) => {
    const existing = await EmailOutbox.findOne({ idempotencyKey });
    if (existing) return existing;

    return EmailOutbox.create({ to, subject, html, template, priority, idempotencyKey });
};

/** Đếm số email đã SENT từ đầu ngày UTC (00:00:00) tới hiện tại. */
const countSentToday = async (now = new Date()) => {
    const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return EmailOutbox.countDocuments({ status: "SENT", updatedAt: { $gte: startOfDay } });
};

/** Quét và gửi lô email tiếp theo, tôn trọng giới hạn dailyLimit và ưu tiên priority. */
const processNextBatch = async ({ dailyLimit = 100, batchSize = 10, sender, now = new Date() } = {}) => {
    const sentToday = await countSentToday(now);
    if (sentToday >= dailyLimit) {
        return { processed: 0, sent: 0, failed: 0, quotaReached: true };
    }

    const remainingQuota = Math.min(batchSize, dailyLimit - sentToday);
    const candidates = await EmailOutbox.find({
        status: { $in: ["PENDING", "FAILED"] },
        nextRetryAt: { $lte: now },
        $expr: { $lt: ["$attempts", "$maxAttempts"] },
    })
        .sort({ priority: 1, createdAt: 1 })
        .limit(remainingQuota);

    let sent = 0;
    let failed = 0;

    for (const job of candidates) {
        // Atomic Lock: chỉ worker giành được PENDING/FAILED -> SENDING mới được gửi
        const locked = await EmailOutbox.findOneAndUpdate(
            { _id: job._id, status: { $in: ["PENDING", "FAILED"] } },
            { $set: { status: "SENDING" } },
            { new: true },
        );
        if (!locked) continue;

        try {
            const res = await sender({ to: locked.to, subject: locked.subject, html: locked.html });
            locked.status = "SENT";
            locked.providerMessageId = res?.id || null;
            locked.lastError = null;
            await locked.save();
            sent += 1;
        } catch (err) {
            locked.attempts += 1;
            locked.status = "FAILED";
            locked.lastError = err.message || "Unknown error";
            locked.nextRetryAt = computeNextRetry(locked.attempts, now);
            await locked.save();
            failed += 1;
        }
    }

    return { processed: sent + failed, sent, failed, quotaReached: false };
};

module.exports = { computeNextRetry, enqueueEmail, countSentToday, processNextBatch };