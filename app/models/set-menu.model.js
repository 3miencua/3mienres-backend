const mongoose = require("mongoose");

const setMenuSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: [true, "Ten mam com la bat buoc"],
            unique: true,
            trim: true,
        },
        slug: {
            type: String,
            unique: true,
            trim: true,
        },
        description: {
            type: String,
            default: "",
        },
        region: {
            type: String,
            enum: ["Bắc", "Trung", "Nam", "3 Miền"],
            default: "3 Miền",
        },
        serves: {
            type: Number,
            required: true,
            min: [1, "Số người ăn tối thiểu là 1"],
            default: 4,
        },
        items: [
            {
                dish: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "Dish",
                    required: true,
                },
                quantity: {
                    type: Number,
                    required: true,
                    min: 1,
                    default: 1,
                },
            },
        ],
        price: {
            type: Number,
            required: [true, "Giá mâm cơm là bắt buộc"],
            min: [0, "Giá không được âm"],
        },
        image: {
            type: String,
            default: "",
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        deletedAt: {
            type: Date,
            default: null,
        },
    },
    { timestamps: true, optimisticConcurrency: true }
);

module.exports = mongoose.model("SetMenu", setMenuSchema);