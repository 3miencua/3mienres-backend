// Kiểm thử chống trả trùng của luồng thanh toán online:
// Idempotency-Key khi tạo link, quyền sở hữu đơn, và ghi nhận callback/IPN chỉ 1 lần.
jest.mock("../app/core/realtime/socket", () => ({ emitEvent: jest.fn() }));
jest.mock("../app/modules/invoice/invoice.service", () => ({ finalizeSession: jest.fn() }));
jest.mock("../app/integrations/email/notifier", () => ({ notifyDepositConfirmed: jest.fn() }));

const Reservation = require("../app/modules/reservation/reservation.model");
const Payment = require("../app/modules/payment/payment.model");
const vnpay = require("../app/integrations/vnpay/vnpay");
const momo = require("../app/integrations/momo/momo");
const ctrl = require("../app/modules/payment/payment.controller");
const settlement = require("../app/modules/payment/payment-settlement.service");

const RES_ID = "64b7f0c2a1b2c3d4e5f60718";
const USER_ID = "64b7f0c2a1b2c3d4e5f60799";
const PAY_ID = "64b7f0c2a1b2c3d4e5f60700";
const KEY = "4f1c2b7e-9a7d-4a51-8c55-1f0e2d3c4b5a";

afterEach(() => jest.restoreAllMocks());

function mockRes() {
  const res = { headers: {} };
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  res.set = jest.fn((k, v) => {
    res.headers[k] = v;
    return res;
  });
  return res;
}

function mockReq({ key = KEY, body = {}, user = { _id: USER_ID, role: "customer" } } = {}) {
  return { body, user, ip: "127.0.0.1", get: (h) => (h === "Idempotency-Key" ? key : undefined) };
}

function reservation(over = {}) {
  return {
    _id: RES_ID,
    user: USER_ID,
    reservationCode: "RES-ABC123",
    customerPhone: "0901234567",
    status: "PENDING",
    depositStatus: "UNPAID",
    depositAmount: 200000,
    ...over,
  };
}

function paymentDoc(over = {}) {
  const doc = {
    _id: PAY_ID,
    refType: "RESERVATION",
    refId: RES_ID,
    provider: "VNPAY",
    amount: 200000,
    status: "INIT",
    payUrl: "https://sandbox.vnpayment.vn/pay?x=1",
    txnRef: `D-${RES_ID}-1`,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    ...over,
  };
  doc.save = jest.fn().mockResolvedValue(doc);
  return doc;
}

async function run(req) {
  const res = mockRes();
  let err;
  await ctrl.create(req, res).catch((e) => (err = e));
  return { res, err };
}

// Payment.findOne trả "replay" ở lần gọi đầu (tra theo khóa), "live" ở lần thứ 2 (tra link còn hạn)
function mockFindOne(replay, live = null) {
  const spy = jest.spyOn(Payment, "findOne");
  spy.mockImplementationOnce(() => Promise.resolve(replay));
  spy.mockImplementationOnce(() => ({ sort: () => Promise.resolve(live) }));
  return spy;
}

describe("createPayment: Idempotency-Key", () => {
  test("thiếu khóa → 400, không đụng DB", async () => {
    const find = jest.spyOn(Reservation, "findById");
    const { err } = await run(mockReq({ key: "", body: { provider: "VNPAY", reservationId: RES_ID } }));
    expect(err.statusCode).toBe(400);
    expect(find).not.toHaveBeenCalled();
  });

  test("lần đầu: tạo 1 Payment, gọi cổng 1 lần, trả 201 kèm payUrl", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation());
    mockFindOne(null, null);
    const created = paymentDoc({ payUrl: null });
    const create = jest.spyOn(Payment, "create").mockResolvedValue(created);
    const gateway = jest.spyOn(vnpay, "createPaymentUrl").mockReturnValue("https://sandbox/pay?ok");

    const { res, err } = await run(mockReq({ body: { provider: "VNPAY", reservationId: RES_ID } }));
    expect(err).toBeUndefined();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: KEY, amount: 200000, provider: "VNPAY" }));
    expect(gateway).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json.mock.calls[0][0].data.pay_url).toBe("https://sandbox/pay?ok");
  });

  test("gửi lại cùng khóa → trả đúng Payment cũ, không tạo mới, không gọi cổng", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation());
    mockFindOne(paymentDoc());
    const create = jest.spyOn(Payment, "create");
    const gateway = jest.spyOn(vnpay, "createPaymentUrl");

    const { res } = await run(mockReq({ body: { provider: "VNPAY", reservationId: RES_ID } }));
    expect(create).not.toHaveBeenCalled();
    expect(gateway).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.headers["Idempotent-Replayed"]).toBe("true");
    expect(res.json.mock.calls[0][0].data.id).toBe(PAY_ID);
  });

  test("gửi lại cùng khóa sau khi đơn đã cọc → vẫn trả kết quả cũ (PAID), không báo lỗi", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation({ depositStatus: "PAID", status: "CONFIRMED" }));
    mockFindOne(paymentDoc({ status: "PAID", paidAt: new Date() }));
    const { res, err } = await run(mockReq({ body: { provider: "VNPAY", reservationId: RES_ID } }));
    expect(err).toBeUndefined();
    expect(res.json.mock.calls[0][0].data.status).toBe("PAID");
    expect(res.json.mock.calls[0][0].data.pay_url).toBeNull();
  });

  test("dùng lại khóa cho cổng khác → 422", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation());
    mockFindOne(paymentDoc({ provider: "VNPAY" }));
    const { err } = await run(mockReq({ body: { provider: "MOMO", reservationId: RES_ID } }));
    expect(err.statusCode).toBe(422);
  });

  test("khóa mới nhưng còn link cùng cổng chưa hết hạn → dùng lại link, không gọi cổng", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation());
    mockFindOne(null, paymentDoc());
    const create = jest.spyOn(Payment, "create");
    const gateway = jest.spyOn(vnpay, "createPaymentUrl");
    const { res } = await run(mockReq({ key: "another-key-1234567890", body: { provider: "VNPAY", reservationId: RES_ID } }));
    expect(create).not.toHaveBeenCalled();
    expect(gateway).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].data.id).toBe(PAY_ID);
  });

  test("2 request cùng khóa chạy song song: request thua bắt E11000 và trả bản ghi của request thắng", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation());
    const spy = mockFindOne(null, null);
    spy.mockImplementationOnce(() => Promise.resolve(paymentDoc()));
    jest.spyOn(Payment, "create").mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 }));
    const gateway = jest.spyOn(vnpay, "createPaymentUrl");
    const { res, err } = await run(mockReq({ body: { provider: "VNPAY", reservationId: RES_ID } }));
    expect(err).toBeUndefined();
    expect(gateway).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].data.id).toBe(PAY_ID);
  });

  test("cổng lỗi khi tạo link → Payment chuyển FAILED, trả 502", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation());
    mockFindOne(null, null);
    const created = paymentDoc({ provider: "MOMO", payUrl: null });
    jest.spyOn(Payment, "create").mockResolvedValue(created);
    jest.spyOn(momo, "createPaymentUrl").mockRejectedValue(new Error("timeout"));
    const { err } = await run(mockReq({ body: { provider: "MOMO", reservationId: RES_ID } }));
    expect(err.statusCode).toBe(502);
    expect(created.status).toBe("FAILED");
    expect(created.save).toHaveBeenCalled();
  });
});

describe("createPayment: quyền và trạng thái đơn", () => {
  test("đơn của người khác → 404", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation({ user: "64b7f0c2a1b2c3d4e5f60000" }));
    const { err } = await run(mockReq({ body: { provider: "VNPAY", reservationId: RES_ID } }));
    expect(err.statusCode).toBe(404);
  });

  test("khách vãng lai sai số điện thoại → 404", async () => {
    jest.spyOn(Reservation, "findOne").mockResolvedValue(reservation());
    const { err } = await run(mockReq({ user: undefined, body: { provider: "VNPAY", code: "RES-ABC123", phone: "0999999999" } }));
    expect(err.statusCode).toBe(404);
  });

  test("đơn đã cọc (khóa mới) → 409", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation({ depositStatus: "PAID" }));
    mockFindOne(null);
    const { err } = await run(mockReq({ body: { provider: "VNPAY", reservationId: RES_ID } }));
    expect(err.statusCode).toBe(409);
  });

  test("đã quá giờ hẹn → 409", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation({ startAt: new Date(Date.now() - 3600 * 1000) }));
    mockFindOne(null);
    const { err } = await run(mockReq({ body: { provider: "VNPAY", reservationId: RES_ID } }));
    expect(err.statusCode).toBe(409);
  });

  test("đơn đã hủy → 409", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation({ status: "CANCELLED" }));
    mockFindOne(null);
    const { err } = await run(mockReq({ body: { provider: "VNPAY", reservationId: RES_ID } }));
    expect(err.statusCode).toBe(409);
  });
});

describe("handleGatewayResult: ghi nhận đúng 1 lần", () => {
  const base = { provider: "VNPAY", txnRef: `D-${RES_ID}-1`, success: true, amount: 200000, gatewayTxnId: "14012345", code: "00", raw: {} };

  test("lần đầu: Payment → PAID, đơn → đã cọc + CONFIRMED", async () => {
    jest.spyOn(Payment, "findOne").mockResolvedValue(paymentDoc());
    const claim = jest.spyOn(Payment, "findOneAndUpdate").mockResolvedValue(paymentDoc({ status: "PAID" }));
    const upd = jest
      .spyOn(Reservation, "findOneAndUpdate")
      .mockResolvedValueOnce(reservation({ depositStatus: "PAID" }))
      .mockResolvedValueOnce(reservation({ depositStatus: "PAID", status: "CONFIRMED" }));

    const result = await settlement.handleGatewayResult(base);
    expect(result.status).toBe("ok");
    expect(claim.mock.calls[0][0]).toEqual({ _id: PAY_ID, status: { $ne: "PAID" } });
    expect(claim.mock.calls[0][1]).toEqual(expect.objectContaining({ status: "PAID", gatewayTxnId: "14012345" }));
    expect(upd.mock.calls[0][0]).toEqual({ _id: RES_ID, depositStatus: { $ne: "PAID" }, status: { $in: ["PENDING", "CONFIRMED"] } });
    expect(upd.mock.calls[0][1]).toEqual(expect.objectContaining({ depositStatus: "PAID", depositMethod: "VNPAY" }));
  });

  test("IPN đến sau return URL → already, không đụng đơn", async () => {
    jest.spyOn(Payment, "findOne").mockResolvedValue(paymentDoc({ status: "PAID" }));
    const upd = jest.spyOn(Reservation, "findOneAndUpdate");
    expect((await settlement.handleGatewayResult(base)).status).toBe("already");
    expect(upd).not.toHaveBeenCalled();
  });

  test("2 callback song song: bên thua không giành được bản ghi → already", async () => {
    jest.spyOn(Payment, "findOne").mockResolvedValue(paymentDoc());
    jest.spyOn(Payment, "findOneAndUpdate").mockResolvedValue(null);
    const upd = jest.spyOn(Reservation, "findOneAndUpdate");
    expect((await settlement.handleGatewayResult(base)).status).toBe("already");
    expect(upd).not.toHaveBeenCalled();
  });

  test("đơn đã được cọc bằng giao dịch khác → khoản này đánh dấu cần hoàn", async () => {
    jest.spyOn(Payment, "findOne").mockResolvedValue(paymentDoc({ provider: "MOMO" }));
    const claimed = paymentDoc({ provider: "MOMO", status: "PAID" });
    jest.spyOn(Payment, "findOneAndUpdate").mockResolvedValue(claimed);
    jest.spyOn(Reservation, "findOneAndUpdate").mockResolvedValue(null);
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation({ depositStatus: "PAID" }));

    const result = await settlement.handleGatewayResult({ ...base, provider: "MOMO" });
    expect(result.refundRequired).toBe(true);
    expect(claimed.refundRequired).toBe(true);
    expect(claimed.save).toHaveBeenCalled();
  });

  test("sai số tiền → Payment FAILED, đơn không đổi", async () => {
    jest.spyOn(Payment, "findOne").mockResolvedValue(paymentDoc());
    const upd = jest.spyOn(Payment, "updateOne").mockResolvedValue({});
    const resUpd = jest.spyOn(Reservation, "findOneAndUpdate");
    expect((await settlement.handleGatewayResult({ ...base, amount: 1000 })).status).toBe("amount_mismatch");
    expect(upd.mock.calls[0][1]).toEqual(expect.objectContaining({ status: "FAILED" }));
    expect(resUpd).not.toHaveBeenCalled();
  });

  test("khách hủy trên cổng → chỉ chuyển INIT sang FAILED", async () => {
    jest.spyOn(Payment, "findOne").mockResolvedValue(paymentDoc());
    const upd = jest.spyOn(Payment, "updateOne").mockResolvedValue({});
    expect((await settlement.handleGatewayResult({ ...base, success: false, code: "24" })).status).toBe("failed");
    expect(upd.mock.calls[0][0]).toEqual({ _id: PAY_ID, status: "INIT" });
  });

  test("callback mang mã của cổng khác → không ghi nhận", async () => {
    jest.spyOn(Payment, "findOne").mockResolvedValue(paymentDoc({ provider: "MOMO" }));
    const claim = jest.spyOn(Payment, "findOneAndUpdate");
    expect((await settlement.handleGatewayResult(base)).status).toBe("not_found");
    expect(claim).not.toHaveBeenCalled();
  });
});
