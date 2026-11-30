const mongoose = require("mongoose");

// Refresh token dạng opaque (chuỗi ngẫu nhiên), chỉ lưu hash SHA-256 trong DB.
// Mỗi lần đăng nhập tạo 1 "family"; mỗi lần refresh sinh token mới cùng family và đánh dấu token cũ đã dùng.
// Nếu 1 token đã dùng/đã thu hồi bị gửi lại (replay) → thu hồi toàn bộ family.
const refreshTokenSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    family: {
      type: String,
      required: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true, // Hết hạn theo thời gian không hoạt động (idle)
    },
    familyExpiresAt: {
      type: Date,
      required: true, // Hạn tuyệt đối của cả family, tính từ lúc đăng nhập
    },
    usedAt: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    userAgent: {
      type: String,
      default: "",
    },
  },
  { timestamps: true },
);

// MongoDB tự xóa bản ghi sau khi family hết hạn tuyệt đối
refreshTokenSchema.index({ familyExpiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("RefreshToken", refreshTokenSchema);
