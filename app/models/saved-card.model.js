// Thẻ khách đã lưu qua dịch vụ Token của VNPay. Không bao giờ lưu số thẻ đầy đủ, CVV hay ngày hết hạn thẻ:
// chỉ token (vô dụng nếu không có khóa bí mật của nhà hàng) và 4 số cuối để khách nhận ra thẻ.
const mongoose = require("mongoose");

const savedCardSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    provider: { type: String, enum: ["VNPAY"], default: "VNPAY" },
    token: { type: String, required: true, select: false },
    last4: { type: String, default: null },
    bin: { type: String, default: null }, // 6 số đầu, đủ để biết ngân hàng / hãng thẻ
    maskedNumber: { type: String, default: null },
    bankCode: { type: String, default: null },
    cardType: { type: String, enum: ["DOMESTIC", "INTERNATIONAL"], default: "DOMESTIC" },
    tokenExpiresAt: { type: Date, default: null },
    isDefault: { type: Boolean, default: false },
    status: { type: String, enum: ["ACTIVE", "REMOVED"], default: "ACTIVE", index: true },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

savedCardSchema.index({ user: 1, token: 1 }, { unique: true });

// Hãng thẻ theo 6 số đầu (chỉ để hiển thị)
savedCardSchema.virtual("brand").get(function brand() {
  const b = this.bin || "";
  if (this.cardType === "DOMESTIC") return "ATM";
  if (/^4/.test(b)) return "VISA";
  if (/^(5[1-5]|2[2-7])/.test(b)) return "MASTERCARD";
  if (/^35/.test(b)) return "JCB";
  if (/^3[47]/.test(b)) return "AMEX";
  return "CARD";
});

savedCardSchema.methods.toPublic = function toPublic() {
  return {
    id: String(this._id),
    brand: this.brand,
    last4: this.last4,
    bankCode: this.bankCode,
    cardType: this.cardType,
    isDefault: this.isDefault,
    tokenExpiresAt: this.tokenExpiresAt,
    lastUsedAt: this.lastUsedAt,
    createdAt: this.createdAt,
  };
};

// Ghi nhận thẻ VNPay vừa trả về. Cùng thẻ (cùng ngân hàng + 4 số cuối) thì thay token, không tạo bản trùng.
savedCardSchema.statics.upsertFromGateway = async function upsertFromGateway(userId, card) {
  if (!card || !card.token) return null;
  const same = await this.findOne({
    user: userId,
    status: "ACTIVE",
    last4: card.last4,
    bankCode: card.bankCode,
    cardType: card.cardType,
  });
  const hasDefault = await this.exists({ user: userId, status: "ACTIVE", isDefault: true });
  if (same) {
    Object.assign(same, card);
    return same.save();
  }
  try {
    return await this.create({ ...card, user: userId, isDefault: !hasDefault });
  } catch (err) {
    // Return URL và IPN cùng mang 1 token đến song song
    if (err && err.code === 11000) return this.findOne({ user: userId, token: card.token });
    throw err;
  }
};

module.exports = mongoose.model("SavedCard", savedCardSchema);
