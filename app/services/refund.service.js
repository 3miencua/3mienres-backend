const Refund = require("../models/refund.model");
const Payment = require("../models/payment.model");
const AppError = require("../errors/app-error");
const { assertRefundWithinLimit } = require("./refund-policy");
const { getGateway } = require("../integrations/payment/gateway-registry");

/** Bước 1: Tạo yêu cầu hoàn tiền (Idempotent theo idempotencyKey). */
const requestRefund = async ({ paymentId, amount, reason = "", policyTier = "MANUAL", idempotencyKey, requestedBy = null }) => {
    // 1. Idempotency: nếu đã từng tạo với key này -> trả về bản ghi cũ luôn
    const existing = await Refund.findOne({ idempotencyKey });
    if (existing) return existing;

    // 2. Kiểm tra Payment phải tồn tại và đã PAID
    const payment = await Payment.findById(paymentId);
    if (!payment || payment.status !== "PAID") {
        throw AppError.of("VALIDATION_ERROR", "Chỉ được hoàn tiền cho giao dịch đã thanh toán");
    }

    // 3. Tính tổng tiền đã/đang hoàn của payment này (trừ REJECTED & FAILED)
    const activeRefunds = await Refund.find({
        payment: payment._id,
        status: { $nin: ["REJECTED", "FAILED"] },
    });
    const alreadyRefunded = activeRefunds.reduce((sum, r) => sum + r.amount, 0);

    const validAmount = assertRefundWithinLimit(payment.amount, alreadyRefunded, amount);

    return Refund.create({ payment: payment._id, amount: validAmount, policyTier, reason, idempotencyKey, requestedBy })
};

/** Bước 2: Thực thi hoàn tiền với Atomic State Lock chống Double Refund. */
const executeRefund = async (refundId, { approvedBy = null } = {}) => {
    // Atomic Lock: chỉ 1 request duy nhất giành được quyền chuyển APPROVED/FAILED -> PROCESSING
    const locked = await Refund.findOneAndUpdate(
        { _id: refundId, status: { $in: ["APPROVED", "FAILED"] } },
        { $set: { status: "PROCESSING", approvedBy } },
        { new: true },
    );
    if (!locked) {
        throw AppError.of("CONFLICT", "Yêu cầu hoàn tiền đang được xử lý hoặc không ở trạng thái hợp lệ");
    }

    const payment = await Payment.findById(locked.payment);
    const gateway = getGateway(payment.provider);

    try {
        const result = await gateway.refund({ payment, amount: locked.amount, idempotencyKey: locked.idempotencyKey });
        locked.status = "SUCCEEDED";
        locked.gatewayRefundId = result.gatewayRefundId || null;
        await locked.save();
        return locked;
    } catch (err) {
        // Nếu gọi cổng lỗi mạng -> đưa về FAILED để sau retry được
        locked.status = "FAILED";
        await locked.save();
        throw err;
    }
};

module.exports = { requestRefund, executeRefund };