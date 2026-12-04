const { assertRefundWithinLimit, canRefundTransition } = require("../app/services/refund-policy");
const { registerGateway, getGateway } = require("../app/integrations/payment/gateway-registry");

describe("Module 10A - Refund Guard & Payment Strategy Registry", () => {
    test("cho phép hoàn từng phần nếu tổng <= số tiền đã trả", () => {
        expect(assertRefundWithinLimit(200000, 50000, 100000)).toBe(100000);
    });

    test("chặn hoàn tiền khi tổng vượt quá số tiền khách đã thanh toán", () => {
        expect(() => assertRefundWithinLimit(200000, 150000, 60000)).toThrow();
    });

    test("kiểm soát vòng đời Refund: SUCCEEDED không thể chuyển ngược, FAILED được phép retry", () => {
        expect(canRefundTransition("SUCCEEDED", "PROCESSING")).toBe(false);
        expect(canRefundTransition("FAILED", "PROCESSING")).toBe(true);
    });

    test("Strategy Registry trả đúng adapter đã đăng ký và từ chối cổng lạ", () => {
        const fakeStripe = { createPayment: jest.fn(), refund: jest.fn() };
        registerGateway("STRIPE", fakeStripe);

        expect(getGateway("stripe")).toBe(fakeStripe);
        expect(() => getGateway("UNKNOWN_PAY")).toThrow();
    });
});