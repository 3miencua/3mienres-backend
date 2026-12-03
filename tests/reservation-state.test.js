const { canTransition, assertTransition } = require("../app/services/reservation-state");

describe("reservation-state - State Machine Đặt bàn (PLAN §3.2)", () => {
    test("cho phép HELD -> CONFIRMED khi khách thanh toán thành công", () => {
        expect(canTransition("HELD", "CONFIRMED")).toBe(true);
        expect(assertTransition("HELD", "CONFIRMED")).toBe("CONFIRMED");
    });

    test("cho phép luồng chuẩn CONFIRMED -> ARRIVED -> COMPLETED", () => {
        expect(canTransition("CONFIRMED", "ARRIVED")).toBe(true);
        expect(canTransition("ARRIVED", "COMPLETED")).toBe(true);
    });

    test("từ chối chuyển từ COMPLETED sang CANCELLED_BY_GUEST (ném lỗi 409)", () => {
        expect(canTransition("COMPLETED", "CANCELLED_BY_GUEST")).toBe(false);
        expect(() => assertTransition("COMPLETED", "CANCELLED_BY_GUEST")).toThrow();
    });

    test("từ chối đơn đã EXPIRED (hết 10 phút giữ chỗ) nhảy về CONFIRMED", () => {
        expect(canTransition("EXPIRED", "CONFIRMED")).toBe(false);
        expect(() => assertTransition("EXPIRED", "CONFIRMED")).toThrow();
    });

    test("từ chối đơn NO_SHOW nhảy sang ARRIVED", () => {
        expect(canTransition("NO_SHOW", "ARRIVED")).toBe(false);
        expect(() => assertTransition("NO_SHOW", "ARRIVED")).toThrow();
    });
});