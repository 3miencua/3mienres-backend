const mongoose = require("mongoose");

const otpCodeSchema = new mongoose.Schema(
    {
        email: { type: String, required: true, trim: true, lowercase: true, index: true },
        purpose: {
            type: String,
            enum: ["REGISTER", "RESET_PASSWORD", "UNLOCK_ACCOUNT"],
            required: true,
        },
        // Chỉ lưu mã băm SHA-256, không bao giờ lưu OTP gốc trong DB
        codeHash: { type: String, required: true },
        attempts: { type: Number, default: 0 },
        maxAttempts: { type: Number, default: 5 },
        lastSentAt: { type: Date, default: () => new Date() },
        expiresAt: { type: Date, required: true },
    },
    { timestamps: true },
);

// TTL Index: MongoDB tự động xóa bản ghi ngay khi qua thời điểm expiresAt
otpCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpCodeSchema.index({ email: 1, purpose: 1 }, { unique: true });

module.exports = mongoose.model("OtpCode", otpCodeSchema);