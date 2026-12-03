const AppError = require("../errors/app-error");
const { roundMoney } = require("../utils/money");

const FREE_SHIP_THRESHOLD = 250000;
const MIN_DELIVERY_SUBTOTAL = 100000;
const MAX_COD_TOTAL = 1000000;

const GUEST_CANCELLABLE = ["PENDING_PAYMENT", "PLACED", "CONFIRMED"];

/**
 * Tính tiền đơn mang đi / giao hàng.
 */
const calcTakeawayPricing = ({
    subtotal,
    fulfillment = "PICKUP",
    zoneShippingFee = 0,
    discount = 0,
    payMethod = "VIETQR",
}) => {
    const sub = roundMoney(subtotal);
    if (sub <= 0) throw AppError.of("VALIDATION_ERROR", "Giá trị đơn hàng phải lớn hơn 0");

    let shippingFee = 0;
    if (fulfillment === "DELIVERY") {

        if (sub < MIN_DELIVERY_SUBTOTAL) throw AppError.of("VALIDATION_ERROR", "Đơn giao hàng tối thiểu 100.000 VNĐ");

        if (sub >= FREE_SHIP_THRESHOLD) {
            shippingFee = 0;
        } else shippingFee = roundMoney(zoneShippingFee);
    }

    const safeDiscount = Math.min(roundMoney(discount), sub + shippingFee);
    const total = Math.max(0, sub + shippingFee - safeDiscount);

    if (payMethod === "COD" && total > MAX_COD_TOTAL) throw AppError.of("VALIDATION_ERROR", "Thanh toán COD chỉ áp dụng cho đơn hàng từ 1.000.000 VNĐ trở xuống");


    return { subtotal: sub, shippingFee, discount: safeDiscount, total };
};

const canGuestCancel = (status) => GUEST_CANCELLABLE.includes(status);

module.exports = {
    FREE_SHIP_THRESHOLD,
    MIN_DELIVERY_SUBTOTAL,
    MAX_COD_TOTAL,
    calcTakeawayPricing,
    canGuestCancel,
};