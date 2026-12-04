const AppError = require("../errors/app-error");
const { roundMoney } = require("../utils/money");

const REFUND_TRANSITIONS = {
    REQUESTED: ["APPROVED", "REJECTED"],
    APPROVED: ["PROCESSING"],
    PROCESSING: ["SUCCEEDED", "FAILED"],
    FAILED: ["PROCESSING"], // Cho phép thử lại nếu lỗi mạng đối tác
    SUCCEEDED: [],
    REJECTED: [],
};

/** Kiểm tra tổng số tiền hoàn không bao giờ được vượt quá số tiền khách đã trả. */
const assertRefundWithinLimit = (paymentAmount, alreadyRefunded, requestedAmount) => {
    const paid = roundMoney(paymentAmount);
    const refunded = roundMoney(alreadyRefunded);
    const reqAmt = roundMoney(requestedAmount);

    if (reqAmt <= 0) throw AppError.of("VALIDATION_ERROR", "Số tiền hoàn phải lớn hơn 0");
    if (refunded + reqAmt > paid) throw AppError.of("CONFLICT", "Tổng tiền hoàn không được vượt quá số tiền đã thanh toán");
    return reqAmt;
};

const canRefundTransition = (from, to) => Boolean(REFUND_TRANSITIONS[from]?.includes(to));

module.exports = {
    REFUND_TRANSITIONS,
    assertRefundWithinLimit,
    canRefundTransition,
};