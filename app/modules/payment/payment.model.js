// Sổ giao dịch thanh toán online (PLAN §3.3). Mỗi lần khách bấm "Thanh toán" tạo tối đa 1 bản ghi
// cho mỗi Idempotency-Key; một đơn có thể có nhiều Payment (đổi cổng, thử lại sau khi thất bại).
const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    // Đối tượng được thanh toán. TAKEAWAY để sẵn cho kênh mang đi / giao hàng.
    refType: { type: String, enum: ["RESERVATION", "INVOICE", "TAKEAWAY"], required: true },
    refId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    purpose: { type: String, enum: ["DEPOSIT", "FULL", "BALANCE"], default: "DEPOSIT" },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    provider: { type: String, enum: ["VNPAY", "MOMO"], required: true },
    // Phương thức khách chọn trên trang trả cọc. VNPAY: để khách chọn trên trang VNPay;
    // VNPAY_QR / VNPAY_ATM / VNPAY_INTCARD: đi thẳng vào màn hình tương ứng; VNPAY_SAVED: thẻ đã lưu (Token).
    method: {
      type: String,
      enum: ["VNPAY", "VNPAY_QR", "VNPAY_ATM", "VNPAY_INTCARD", "VNPAY_SAVED", "MOMO"],
      default: function defaultMethod() {
        return this.provider;
      },
    },
    savedCard: { type: mongoose.Schema.Types.ObjectId, ref: "SavedCard", default: null },
    saveCard: { type: Boolean, default: false }, // trả xong thì lưu thẻ (VNPay pay_and_create)
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, default: "VND" },

    // INIT: đã tạo link, chờ khách trả · PAID · FAILED: cổng báo lỗi / khách hủy · EXPIRED: quá hạn link
    status: { type: String, enum: ["INIT", "PAID", "FAILED", "EXPIRED"], default: "INIT", index: true },

    // Khóa chống tạo trùng do client gửi (header Idempotency-Key), duy nhất trong phạm vi 1 đối tượng
    idempotencyKey: { type: String, required: true },
    // Mã tham chiếu gửi sang cổng (vnp_TxnRef / orderId), đã nằm trong dữ liệu cổng ký
    txnRef: { type: String, required: true, unique: true },
    // Mã giao dịch phía cổng (vnp_TransactionNo / transId) — dùng để đối soát, chặn ghi nhận 2 lần
    gatewayTxnId: { type: String, default: null },

    payUrl: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    paidAt: { type: Date, default: null },
    failureReason: { type: String, default: null },

    // Khách đã trả thành công nhưng đơn đã được trả bởi giao dịch khác → phải hoàn lại khoản này
    refundRequired: { type: Boolean, default: false, index: true },
    rawCallback: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

paymentSchema.index({ refType: 1, refId: 1, idempotencyKey: 1 }, { unique: true });
paymentSchema.index(
  { provider: 1, gatewayTxnId: 1 },
  { unique: true, partialFilterExpression: { gatewayTxnId: { $type: "string" } } },
);

module.exports = mongoose.model("Payment", paymentSchema);
