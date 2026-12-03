const mongoose = require("mongoose");

const reservationHoldSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        tables: [{ type: mongoose.Schema.Types.ObjectId, ref: "Table", required: true }],
        startAt: { type: Date, required: true },
        endAt: { type: Date, required: true },
        guestsCount: { type: Number, required: true, min: 1 },
        expiresAt: {
            type: Date,
            required: true,
        },
    },
    { timestamps: true },
);

// TTL Index: MongoDB tự động xóa bản ghi khi qua thời điểm expiresAt (giữ chỗ 10 phút)
reservationHoldSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("ReservationHold", reservationHoldSchema);