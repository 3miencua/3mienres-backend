const { calcTakeawayPricing, canGuestCancel } = require("../app/services/takeaway-policy");

describe("takeaway-policy - Luật Kênh B mang đi & giao hàng (PLAN §9.4)", () => {
    test("giao hàng dưới 250k tính đúng phí ship của vùng", () => {
        const res = calcTakeawayPricing({ subtotal: 150000, fulfillment: "DELIVERY", zoneShippingFee: 25000 });
        expect(res.shippingFee).toBe(25000);
        expect(res.total).toBe(175000);
    });

    test("giao hàng từ 250k trở lên được miễn phí ship (0đ)", () => {
        const res = calcTakeawayPricing({ subtotal: 250000, fulfillment: "DELIVERY", zoneShippingFee: 25000 });
        expect(res.shippingFee).toBe(0);
        expect(res.total).toBe(250000);
    });

    test("chặn đơn giao hàng dưới 100k", () => {
        expect(() =>
            calcTakeawayPricing({ subtotal: 80000, fulfillment: "DELIVERY", zoneShippingFee: 25000 }),
        ).toThrow();
    });

    test("chặn thanh toán COD khi tổng đơn vượt quá 1.000.000đ", () => {
        expect(() =>
            calcTakeawayPricing({ subtotal: 1200000, fulfillment: "PICKUP", payMethod: "COD" }),
        ).toThrow();
    });

    test("khách chỉ được hủy trước khi bếp nấu (PREPARING)", () => {
        expect(canGuestCancel("PLACED")).toBe(true);
        expect(canGuestCancel("CONFIRMED")).toBe(true);
        expect(canGuestCancel("PREPARING")).toBe(false);
        expect(canGuestCancel("DELIVERING")).toBe(false);
    });
});