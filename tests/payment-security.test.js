// Kiểm thử các lớp bảo vệ của luồng thanh toán:
// mã tham chiếu đã ký, xác thực chữ ký bỏ qua tham số lạ, đối chiếu số tiền và chống xử lý trùng.
const crypto = require("crypto");

jest.mock("../app/core/realtime/socket", () => ({ emitEvent: jest.fn() }));
jest.mock("../app/modules/invoice/invoice.service", () => ({ finalizeSession: jest.fn() }));

const Reservation = require("../app/modules/reservation/reservation.model");
const Invoice = require("../app/modules/invoice/invoice.model");
const DiningSession = require("../app/modules/dining-session/dining-session.model");
const vnpay = require("../app/integrations/vnpay/vnpay");
const momo = require("../app/integrations/momo/momo");
const { buildPaymentRef, parsePaymentRef } = require("../app/modules/payment/payment-ref");
const { applyByRef: applyPayment } = require("../app/modules/payment/payment-settlement.service");
const { finalizeSession: finalizeInvoiceSession } = require("../app/modules/invoice/invoice.service");

const ID = "64b7f0c2a1b2c3d4e5f60718";

afterEach(() => jest.restoreAllMocks());

describe("payment-ref", () => {
  test("build rồi parse lại đúng loại và ID", () => {
    expect(parsePaymentRef(buildPaymentRef("deposit", ID))).toEqual({ kind: "deposit", id: ID });
    expect(parsePaymentRef(buildPaymentRef("invoice", ID))).toEqual({ kind: "invoice", id: ID });
  });

  test("từ chối mã sai định dạng", () => {
    expect(parsePaymentRef("RES-123-456")).toBeNull();
    expect(parsePaymentRef("X-" + ID + "-1")).toBeNull();
    expect(parsePaymentRef(undefined)).toBeNull();
  });
});

describe("vnpay.verifyCallback", () => {
  const config = { tmnCode: "T", hashSecret: "SECRET", url: "https://sandbox/pay", returnUrl: "http://x/cb" };

  test("bỏ qua tham số không phải vnp_* (query tự gắn vào returnUrl)", () => {
    const url = vnpay.createPaymentUrl(config, { amount: 50000, txnRef: buildPaymentRef("deposit", ID), orderInfo: "COC" });
    const query = Object.fromEntries(new URL(url).searchParams);
    query.target = "invoice";
    query.reservationId = "anything";
    expect(vnpay.verifyCallback(config, query)).toBe(true);
  });

  test("phát hiện sửa số tiền", () => {
    const url = vnpay.createPaymentUrl(config, { amount: 50000, txnRef: "D-" + ID + "-1", orderInfo: "COC" });
    const query = Object.fromEntries(new URL(url).searchParams);
    query.vnp_Amount = "100";
    expect(vnpay.verifyCallback(config, query)).toBe(false);
  });
});

describe("momo.verifyResultSignature", () => {
  const config = { accessKey: "ACCESS", secretKey: "SECRET" };
  const result = {
    partnerCode: "MOMO",
    orderId: "D-" + ID + "-1",
    requestId: "REQ-1",
    amount: "50000",
    orderInfo: "COC",
    orderType: "momo_wallet",
    transId: "123",
    resultCode: "0",
    message: "Successful.",
    payType: "qr",
    responseTime: "1700000000000",
    extraData: "",
  };
  const sign = (r) => {
    const raw = ["accessKey=ACCESS", ...Object.keys(r).sort().map((k) => `${k}=${r[k]}`)].sort().join("&");
    return crypto.createHmac("sha256", "SECRET").update(raw).digest("hex");
  };

  test("chấp nhận chữ ký đúng, kể cả khi có tham số lạ", () => {
    const params = { ...result, signature: sign(result), target: "x" };
    expect(momo.verifyResultSignature(config, params)).toBe(true);
  });

  test("từ chối khi số tiền bị sửa", () => {
    const params = { ...result, signature: sign(result), amount: "1000" };
    expect(momo.verifyResultSignature(config, params)).toBe(false);
  });
});

describe("applyPayment", () => {
  test("không ghi nhận cọc khi số tiền không khớp", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue({ depositAmount: 200000 });
    const update = jest.spyOn(Reservation, "findOneAndUpdate");
    const result = await applyPayment("deposit", ID, 1000);
    expect(result.status).toBe("amount_mismatch");
    expect(update).not.toHaveBeenCalled();
  });

  test("ghi nhận cọc khi số tiền khớp, cập nhật có điều kiện chưa PAID", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue({ depositAmount: 200000 });
    const update = jest.spyOn(Reservation, "findOneAndUpdate").mockResolvedValue({ reservationCode: "RES-1" });
    const result = await applyPayment("deposit", ID, 200000);
    expect(result.status).toBe("ok");
    expect(update.mock.calls[0][0]).toEqual({ _id: ID, depositStatus: { $ne: "PAID" } });
  });

  test("callback đến lần 2 không xử lý lại (idempotent)", async () => {
    jest.spyOn(Invoice, "findById").mockResolvedValue({ finalAmount: 350000 });
    jest.spyOn(Invoice, "findOneAndUpdate").mockResolvedValue(null);
    const findSession = jest.spyOn(DiningSession, "findById");
    const result = await applyPayment("invoice", ID, 350000);
    expect(result.status).toBe("already");
    expect(findSession).not.toHaveBeenCalled();
    expect(finalizeInvoiceSession).not.toHaveBeenCalled();
  });
});
