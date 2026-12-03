const mongoose = require("mongoose");

const tableSlotSchema = new mongoose.Schema(
    {
        table: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Table",
            required: true,
        },
        slotStart: {
            type: Date,
            required: true,
        },
        reservation: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Reservation",
            default: null,
        },
        hold: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "ReservationHold",
            default: null,
        },
    },
    { timestamps: true },
);

// KHÓA BI QUAN (Unique Index Lock): 1 bàn trong 1 khung 15 phút chỉ thuộc về duy nhất 1 đơn!
tableSlotSchema.index({ table: 1, slotStart: 1 }, { unique: true });

module.exports = mongoose.model("TableSlot", tableSlotSchema);