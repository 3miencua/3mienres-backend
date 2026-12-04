const crypto = require("crypto");
const Refund = require("../app/models/refund.model");
const Payment = require("../app/models/payment.model");
const { executeRefund } = require("../app/services/refund.service");
const { registerGateway } = require("../app/integrations/payment/gateway-registry");
const { verifyHmacSignature } = require("../app/integrations/payment/http-client");

describe("Module 10B - Atomic Refund Lock & Webhook HMAC", () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test("chống Double Refund: nếu không giành được Atomic Lock thì throw CONFLICT và không gọi cổng", async () => {
        // Arrange: giả lập request thứ 2 đến trễ 1ms -> findOneAndUpdate trả về null
        const fakeGateway = { refund: jest.fn() };
        registerGateway("STRIPE", fakeGateway);
        jest.spyOn(Refund, "findOneAndUpdate").mockResolvedValue(null);

        // Act & Assert
        await expect(executeRefund("ref1")).rejects.toThrow();
        expect(fakeGateway.refund).not.toHaveBeenCalled();
    });

    test("giành được Lock và cổng hoàn tiền thành công -> cập nhật SUCCEEDED + gatewayRefundId", async () => {
        // Arrange
        const fakeGateway = { refund: jest.fn().mockResolvedValue({ gatewayRefundId: "re_123" }) };
        registerGateway("STRIPE", fakeGateway);

        const fakeRefund = {
            _id: "ref1",
            payment: "pay1",
            amount: 50000,
            idempotencyKey: "idem-1",
            status: "PROCESSING",
            save: jest.fn().mockResolvedValue(true),
        };
        jest.spyOn(Refund, "findOneAndUpdate").mockResolvedValue(fakeRefund);
        jest.spyOn(Payment, "findById").mockResolvedValue({ _id: "pay1", provider: "STRIPE" });

        // Act
        const result = await executeRefund("ref1", { approvedBy: "admin1" });

        // Assert
        expect(fakeGateway.refund).toHaveBeenCalledTimes(1);
        expect(result.status).toBe("SUCCEEDED");
        expect(result.gatewayRefundId).toBe("re_123");
        expect(fakeRefund.save).toHaveBeenCalled();
    });

    test("verifyHmacSignature trả true khi chữ ký khớp và false khi sai hoặc lệch độ dài", () => {
        // Arrange
        const secret = "my-webhook-secret";
        const payload = '{"event":"refund.succeeded"}';
        const validSig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
        const invalidSig = (validSig[0] === "a" ? "b" : "a") + validSig.slice(1);
        // Act & Assert
        expect(verifyHmacSignature(payload, validSig, secret)).toBe(true);
        expect(verifyHmacSignature(payload, invalidSig, secret)).toBe(false);
        expect(verifyHmacSignature(payload, "abc", secret)).toBe(false);

    });
});