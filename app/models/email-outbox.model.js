const mongoose = require("mongoose");

const emailOutboxSchema = new mongoose.Schema(
    {
        to: { type: String, required: true, trim: true, lowercase: true },
        subject: { type: String, required: true, trim: true },
        html: { type: String, required: true },
        template: { type: String, trim: true, default: "GENERIC" },
        // 1: cao (OTP, cọc), 2: trung bình (xác nhận đơn), 3: thấp
        priority: { type: Number, enum: [1, 2, 3], default: 2, index: true },
        status: {
            type: String,
            enum: ["PENDING", "SENDING", "SENT", "FAILED", "BOUNCED"],
            default: "PENDING",
            index: true,
        },
        attempts: { type: Number, default: 0 },
        maxAttempts: { type: Number, default: 3 },
        nextRetryAt: { type: Date, default: () => new Date(), index: true },
        providerMessageId: { type: String, default: null },
        idempotencyKey: { type: String, required: true, unique: true, trim: true },
        lastError: { type: String, default: null },
    },
    { timestamps: true },
);

module.exports = mongoose.model("EmailOutbox", emailOutboxSchema);