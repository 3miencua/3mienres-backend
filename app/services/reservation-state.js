const AppError = require("../errors/app-error");

const TRANSITIONS = {
    DRAFT: ["HELD", "CONFIRMED"],
    HELD: ["CONFIRMED", "EXPIRED"],
    CONFIRMED: ["ARRIVED", "NO_SHOW", "CANCELLED_BY_GUEST", "CANCELLED_BY_RESTAURANT"],
    ARRIVED: ["COMPLETED"],
    // Các trạng thái kết thúc (Terminal States) -> mảng rỗng [], không đi đâu được nữa!
    COMPLETED: [],
    EXPIRED: [],
    NO_SHOW: [],
    CANCELLED_BY_GUEST: [],
    CANCELLED_BY_RESTAURANT: [],
};

/** Kiểm tra từ trạng thái `from` có được phép chuyển sang `to` không. */
const canTransition = (from, to) => {
    const allowed = TRANSITIONS[from];
    // TODO 1: Nếu !allowed thì return false; ngược lại return allowed.includes(to)
    if (!allowed) {
        return false;
    }
    return allowed.includes(to);
};

/** Chặn ngay với lỗi 409 CONFLICT nếu chuyển trạng thái sai luật. */
const assertTransition = (from, to) => {
    // TODO 2: Nếu !canTransition(from, to) -> throw AppError.of("CONFLICT", `Không thể chuyển đơn đặt bàn từ ${from} sang ${to}`)
    if (!canTransition(from, to)) {
        throw AppError.of("CONFLICT", `Không thể chuyển đơn đặt bàn từ ${from} sang ${to}`)
    }
    return to;
};

module.exports = {
    TRANSITIONS,
    canTransition,
    assertTransition,
};