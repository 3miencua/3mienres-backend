const mongoose = require("mongoose");

const takeawayOrderSchema = new mongoose.Schema(
    {
        code: { type: String, required: true, unique: true, trim: true }, // VD: DH-261203-001
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        customerName: { type: String, required: true, trim: true },
        phone: { type: String, required: true, trim: true },
        email: { type: String, trim: true, default: "" },
        fulfillment: { type: String, enum: ["PICKUP", "DELIVERY"], required: true },
        address: {
            line: { type: String, default: "" },
            ward: { type: String, default: "" },
            district: { type: String, default: "" },
            note: { type: String, default: "" },
        },
        zone: { type: mongoose.Schema.Types.ObjectId, ref: "DeliveryZone", default: null },
        scheduledFor: { type: Date, default: null },
        items: [
            {
                dish: { type: mongoose.Schema.Types.ObjectId, ref: "Dish", required: true },
                name: { type: String, required: true },
                qty: { type: Number, required: true, min: 1 },
                price: { type: Number, required: true, min: 0 },
                note: { type: String, default: "" },
            },
        ],
        subtotal: { type: Number, required: true, min: 0 },
        shippingFee: { type: Number, default: 0, min: 0 },
        discount: { type: Number, default: 0, min: 0 },
        total: { type: Number, required: true, min: 0 },
        payMethod: { type: String, enum: ["VIETQR", "VNPAY", "MOMO", "COD"], required: true },
        paymentStatus: { type: String, enum: ["UNPAID", "PAID", "REFUNDED"], default: "UNPAID" },
        status: {
            type: String,
            enum: [
                "PENDING_PAYMENT",
                "PLACED",
                "CONFIRMED",
                "PREPARING",
                "READY",
                "PICKED_UP",
                "DELIVERING",
                "DELIVERED",
                "DELIVERY_FAILED",
                "REJECTED",
                "CANCELLED",
                "EXPIRED",
            ],
            default: "PENDING_PAYMENT",
        },
        statusHistory: [
            {
                status: { type: String, required: true },
                at: { type: Date, default: Date.now },
                note: { type: String, default: "" },
            },
        ],
        shipper: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        eta: { type: Date, default: null },
        cancelReason: { type: String, default: "" },
    },
    { timestamps: true },
);

module.exports = mongoose.model("TakeawayOrder", takeawayOrderSchema);