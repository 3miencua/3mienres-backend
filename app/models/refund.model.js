const mongoose = require("mongoose");

const refundSchema = new mongoose.Schema(
    {
        payment: { type: mongoose.Schema.Types.ObjectId, ref: "Payment", required: true },
        amount: { type: Number, required: true, min: 1 },
        policyTier: { type: String, enum: ["FULL_24H", "PARTIAL_6H", "RESTAURANT_CANCEL", "MANUAL"], default: "MANUAL" },
        reason: { type: String, trim: true, default: "" },
        status: {
            type: String,
            enum: ["REQUESTED", "APPROVED", "PROCESSING", "SUCCEEDED", "FAILED", "REJECTED"],
            default: "REQUESTED",
        },
        method: { type: String, enum: ["GATEWAY", "BANK_TRANSFER"], default: "GATEWAY" },
        idempotencyKey: { type: String, required: true, unique: true, trim: true },
        requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        gatewayRefundId: { type: String, default: null },
    },
    { timestamps: true },
);

module.exports = mongoose.model("Refund", refundSchema);