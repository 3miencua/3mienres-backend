const mongoose = require("mongoose");

const deliveryZoneSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        district: { type: String, required: true, trim: true },
        wards: { type: [String], default: [] },
        shippingFee: { type: Number, required: true, min: 0 },
        estimatedMinutes: { type: Number, required: true, min: 5, default: 25 },
        isActive: { type: Boolean, default: true },
        deletedAt: { type: Date, default: null },
    },
    { timestamps: true }
);
module.exports = mongoose.model("DeliveryZone", deliveryZoneSchema);