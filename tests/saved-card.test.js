// Kiểm thử chọn phương thức trả cọc và thẻ đã lưu (VNPay Token):
// đúng mã ngân hàng, chỉ chủ thẻ dùng được thẻ, lưu thẻ đúng tài khoản, xóa thẻ không để lại token.
jest.mock("../app/socket", () => ({ emitEvent: jest.fn() }));
jest.mock("../app/controllers/invoice.controller", () => ({ finalizeInvoiceSession: jest.fn() }));
jest.mock("../app/utils/notifier", () => ({ notifyDepositConfirmed: jest.fn() }));

const config = require("../app/config");
const Reservation = require("../app/models/reservation.model");
const Payment = require("../app/models/payment.model");
const SavedCard = require("../app/models/saved-card.model");
const vnpay = require("../app/utils/vnpay");
const vnpayToken = require("../app/utils/vnpay-token");
const ctrl = require("../app/controllers/payment.controller");
const cardCtrl = require("../app/controllers/payment-method.controller");

const RES_ID = "64b7f0c2a1b2c3d4e5f60718";
const USER_ID = "64b7f0c2a1b2c3d4e5f60799";
const OTHER_ID = "64b7f0c2a1b2c3d4e5f60798";
const CARD_ID = "64b7f0c2a1b2c3d4e5f60711";
const PAY_ID = "64b7f0c2a1b2c3d4e5f60700";
const KEY = "4f1c2b7e-9a7d-4a51-8c55-1f0e2d3c4b5a";

const tokenWas = config.vnpay.tokenEnabled;
beforeEach(() => {
  config.vnpay.tokenEnabled = true;
});
afterEach(() => {
  config.vnpay.tokenEnabled = tokenWas;
  jest.restoreAllMocks();
});

function mockRes() {
  const res = { headers: {} };
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  res.redirect = jest.fn(() => res);
  res.set = jest.fn(() => res);
  return res;
}

function mockReq({ body = {}, user = { _id: USER_ID, role: "customer" }, params = {}, query = {} } = {}) {
  return { body, user, params, query, ip: "127.0.0.1", get: (h) => (h === "Idempotency-Key" ? KEY : undefined) };
}

function reservation() {
  return {
    _id: RES_ID,
    user: USER_ID,
    reservationCode: "RES-ABC123",
    customerPhone: "0901234567",
    status: "PENDING",
    depositStatus: "UNPAID",
    depositAmount: 200000,
  };
}

function paymentDoc(over = {}) {
  const doc = {
    _id: PAY_ID,
    refType: "RESERVATION",
    refId: RES_ID,
    provider: "VNPAY",
    method: "VNPAY",
    amount: 200000,
    status: "INIT",
    payUrl: null,
    txnRef: `D-${RES_ID}-1`,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    ...over,
  };
  doc.save = jest.fn().mockResolvedValue(doc);
  return doc;
}

function card(over = {}) {
  return { _id: CARD_ID, user: USER_ID, token: "tok_secret", status: "ACTIVE", tokenExpiresAt: null, ...over };
}

// Không có Payment cũ: lần tra khóa và lần tra link còn hạn đều trống
function noExistingPayment() {
  const spy = jest.spyOn(Payment, "findOne");
  spy.mockImplementationOnce(() => Promise.resolve(null));
  spy.mockImplementationOnce(() => ({ sort: () => Promise.resolve(null) }));
  return spy;
}

async function create(req) {
  const res = mockRes();
  const next = jest.fn();
  await ctrl.createPayment(req, res, next);
  return { res, next, err: next.mock.calls[0] && next.mock.calls[0][0] };
}

describe("createPayment: chọn phương thức", () => {
  test.each([
    ["VNPAY_QR", "VNPAYQR"],
    ["VNPAY_ATM", "VNBANK"],
    ["VNPAY_INTCARD", "INTCARD"],
    ["VNPAY", undefined],
  ])("%s → gửi VNPay bankCode %s", async (method, bankCode) => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation());
    noExistingPayment();
    const created = jest.spyOn(Payment, "create").mockResolvedValue(paymentDoc({ method }));
    const gateway = jest.spyOn(vnpay, "createPaymentUrl").mockReturnValue("https://sandbox/pay");

    const { res, err } = await create(mockReq({ body: { method, reservationId: RES_ID } }));
    expect(err).toBeUndefined();
    expect(created).toHaveBeenCalledWith(expect.objectContaining({ method, provider: "VNPAY", saveCard: false }));
    expect(gateway.mock.calls[0][1].bankCode || undefined).toBe(bankCode);
    expect(res.status).toHaveBeenCalledWith(201);
  });

  test("phương thức lạ → 400", async () => {
    const { err } = await create(mockReq({ body: { method: "BITCOIN", reservationId: RES_ID } }));
    expect(err.statusCode).toBe(400);
  });

  test("cùng khóa nhưng đổi phương thức → 422", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation());
    jest.spyOn(Payment, "findOne").mockResolvedValueOnce(paymentDoc({ method: "VNPAY_QR", payUrl: "https://x" }));
    const { err } = await create(mockReq({ body: { method: "VNPAY_ATM", reservationId: RES_ID } }));
    expect(err.statusCode).toBe(422);
  });
});

describe("createPayment: thẻ đã lưu", () => {
  test("chưa đăng nhập → 401, không tra thẻ", async () => {
    const find = jest.spyOn(SavedCard, "findOne");
    const { err } = await create(
      mockReq({ user: null, body: { method: "VNPAY_SAVED", cardId: CARD_ID, code: "RES-ABC123", phone: "0901234567" } }),
    );
    expect(err.statusCode).toBe(401);
    expect(find).not.toHaveBeenCalled();
  });

  test("dịch vụ Token chưa bật → 503", async () => {
    config.vnpay.tokenEnabled = false;
    const { err } = await create(mockReq({ body: { method: "VNPAY_SAVED", cardId: CARD_ID, reservationId: RES_ID } }));
    expect(err.statusCode).toBe(503);
  });

  test("thẻ của người khác → 404 (tra theo cả user)", async () => {
    const find = jest.spyOn(SavedCard, "findOne").mockReturnValue({ select: () => Promise.resolve(null) });
    const { err } = await create(mockReq({ body: { method: "VNPAY_SAVED", cardId: CARD_ID, reservationId: RES_ID } }));
    expect(err.statusCode).toBe(404);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ _id: CARD_ID, user: USER_ID, status: "ACTIVE" }));
  });

  test("thẻ hết hạn lưu → 409", async () => {
    jest
      .spyOn(SavedCard, "findOne")
      .mockReturnValue({ select: () => Promise.resolve(card({ tokenExpiresAt: new Date(Date.now() - 1000) })) });
    const { err } = await create(mockReq({ body: { method: "VNPAY_SAVED", cardId: CARD_ID, reservationId: RES_ID } }));
    expect(err.statusCode).toBe(409);
  });

  test("thẻ hợp lệ → link token_pay mang token, ghi lastUsedAt", async () => {
    jest.spyOn(SavedCard, "findOne").mockReturnValue({ select: () => Promise.resolve(card()) });
    const touched = jest.spyOn(SavedCard, "updateOne").mockResolvedValue({});
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation());
    noExistingPayment();
    const created = jest.spyOn(Payment, "create").mockResolvedValue(paymentDoc({ method: "VNPAY_SAVED" }));
    const tokenPay = jest.spyOn(vnpayToken, "tokenPayUrl").mockReturnValue("https://sandbox/token-pay");
    const normal = jest.spyOn(vnpay, "createPaymentUrl");

    const { res, err } = await create(mockReq({ body: { method: "VNPAY_SAVED", cardId: CARD_ID, reservationId: RES_ID } }));
    expect(err).toBeUndefined();
    expect(created).toHaveBeenCalledWith(expect.objectContaining({ method: "VNPAY_SAVED", savedCard: CARD_ID }));
    expect(tokenPay.mock.calls[0][1]).toEqual(expect.objectContaining({ token: "tok_secret", amount: 200000 }));
    expect(normal).not.toHaveBeenCalled();
    expect(touched).toHaveBeenCalled();
    // Token không bao giờ lộ ra phản hồi
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain("tok_secret");
  });

  test("thẻ ATM + lưu thẻ + đã đăng nhập → link pay_and_create", async () => {
    jest.spyOn(Reservation, "findById").mockResolvedValue(reservation());
    noExistingPayment();
    const created = jest.spyOn(Payment, "create").mockResolvedValue(paymentDoc({ method: "VNPAY_ATM", saveCard: true }));
    const payCreate = jest.spyOn(vnpayToken, "payAndCreateUrl").mockReturnValue("https://sandbox/pay-create");

    const { err } = await create(mockReq({ body: { method: "VNPAY_ATM", saveCard: true, reservationId: RES_ID } }));
    expect(err).toBeUndefined();
    expect(created).toHaveBeenCalledWith(expect.objectContaining({ saveCard: true }));
    expect(payCreate.mock.calls[0][1]).toEqual(expect.objectContaining({ cardType: "01", appUserId: USER_ID }));
  });

  test("khách vãng lai xin lưu thẻ → bỏ qua, đi link thường", async () => {
    jest.spyOn(Reservation, "findOne").mockResolvedValue(reservation());
    noExistingPayment();
    const created = jest.spyOn(Payment, "create").mockResolvedValue(paymentDoc({ method: "VNPAY_ATM" }));
    const payCreate = jest.spyOn(vnpayToken, "payAndCreateUrl");
    jest.spyOn(vnpay, "createPaymentUrl").mockReturnValue("https://sandbox/pay");

    await create(
      mockReq({ user: null, body: { method: "VNPAY_ATM", saveCard: true, code: "RES-ABC123", phone: "0901234567" } }),
    );
    expect(created).toHaveBeenCalledWith(expect.objectContaining({ saveCard: false }));
    expect(payCreate).not.toHaveBeenCalled();
  });
});

describe("Kết quả Token từ VNPay", () => {
  const params = (over = {}) => ({
    vnp_txn_ref: `D-${RES_ID}-1`,
    vnp_response_code: "00",
    vnp_transaction_status: "00",
    vnp_amount: "20000000",
    vnp_transaction_no: "14000001",
    vnp_app_user_id: USER_ID,
    vnp_token: "tok_new",
    vnp_card_number: "970419xxxxxx1234",
    vnp_bank_code: "NCB",
    vnp_card_type: "01",
    ...over,
  });

  async function ipn(query) {
    const res = mockRes();
    await ctrl.vnpayTokenIpn({ query }, res);
    return res.json.mock.calls[0][0];
  }

  test("sai chữ ký → 97, không đụng DB", async () => {
    const find = jest.spyOn(Payment, "findOne");
    const out = await ipn({ ...params(), vnp_secure_hash: "abc" });
    expect(out.RspCode).toBe("97");
    expect(find).not.toHaveBeenCalled();
  });

  test("trả xong + saveCard → lưu thẻ cho đúng tài khoản", async () => {
    jest.spyOn(vnpayToken, "verify").mockReturnValue(true);
    jest.spyOn(Payment, "findOne").mockResolvedValue(paymentDoc({ status: "PAID", saveCard: true, user: USER_ID }));
    const upsert = jest.spyOn(SavedCard, "upsertFromGateway").mockResolvedValue({});

    const out = await ipn(params());
    expect(out.RspCode).toBe("02"); // đã ghi nhận trước đó: không cộng tiền lần 2
    expect(upsert).toHaveBeenCalledWith(USER_ID, expect.objectContaining({ token: "tok_new", last4: "1234", cardType: "DOMESTIC" }));
  });

  test("token gửi về cho tài khoản khác → không lưu thẻ", async () => {
    jest.spyOn(vnpayToken, "verify").mockReturnValue(true);
    jest.spyOn(Payment, "findOne").mockResolvedValue(paymentDoc({ status: "PAID", saveCard: true, user: USER_ID }));
    const upsert = jest.spyOn(SavedCard, "upsertFromGateway");
    await ipn(params({ vnp_app_user_id: OTHER_ID }));
    expect(upsert).not.toHaveBeenCalled();
  });

  test("giao dịch thất bại → không lưu thẻ", async () => {
    jest.spyOn(vnpayToken, "verify").mockReturnValue(true);
    jest.spyOn(Payment, "findOne").mockResolvedValue(paymentDoc({ saveCard: true, user: USER_ID }));
    jest.spyOn(Payment, "updateOne").mockResolvedValue({});
    const upsert = jest.spyOn(SavedCard, "upsertFromGateway");
    await ipn(params({ vnp_response_code: "24" }));
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe("vnpay-token", () => {
  test("ký rồi xác thực khớp; sửa 1 tham số thì không khớp", () => {
    const cfg = { hashSecret: "SECRET" };
    const q = { vnp_txn_ref: "T-1", vnp_response_code: "00", vnp_token: "abc" };
    q.vnp_secure_hash = vnpay.sign(cfg.hashSecret, { ...q });
    expect(vnpayToken.verify(cfg, q)).toBe(true);
    expect(vnpayToken.verify(cfg, { ...q, vnp_token: "xyz" })).toBe(false);
  });

  test("readCard chỉ lấy số đã che, 4 số cuối và hạn token", () => {
    const c = vnpayToken.readCard({
      vnp_token: "t",
      vnp_card_number: "411111xxxxxx1111",
      vnp_card_type: "02",
      vnp_token_exp_date: "202812",
    });
    expect(c).toEqual(expect.objectContaining({ last4: "1111", bin: "411111", cardType: "INTERNATIONAL" }));
    expect(c.tokenExpiresAt.getFullYear()).toBe(2028);
    expect(c.tokenExpiresAt.getMonth()).toBe(11);
  });
});

describe("Quản lý thẻ đã lưu", () => {
  test("thêm thẻ khi chưa bật Token → 503", async () => {
    config.vnpay.tokenEnabled = false;
    const next = jest.fn();
    await cardCtrl.startAddCard(mockReq({ body: { cardType: "DOMESTIC" } }), mockRes(), next);
    expect(next.mock.calls[0][0].statusCode).toBe(503);
  });

  test("callback lưu thẻ sai chữ ký → về hồ sơ báo invalid, không lưu", async () => {
    const upsert = jest.spyOn(SavedCard, "upsertFromGateway");
    const res = mockRes();
    await cardCtrl.addCardCallback(mockReq({ query: { vnp_app_user_id: USER_ID, vnp_token: "t", vnp_secure_hash: "x" } }), res);
    expect(upsert).not.toHaveBeenCalled();
    expect(res.redirect.mock.calls[0][0]).toContain("card=invalid");
  });

  test("callback lưu thẻ hợp lệ → lưu cho user trong dữ liệu đã ký", async () => {
    jest.spyOn(vnpayToken, "verify").mockReturnValue(true);
    const upsert = jest.spyOn(SavedCard, "upsertFromGateway").mockResolvedValue({});
    const res = mockRes();
    await cardCtrl.addCardCallback(
      mockReq({ query: { vnp_app_user_id: USER_ID, vnp_response_code: "00", vnp_token: "t", vnp_card_number: "970419xxxxxx9876" } }),
      res,
    );
    expect(upsert).toHaveBeenCalledWith(USER_ID, expect.objectContaining({ token: "t", last4: "9876" }));
    expect(res.redirect.mock.calls[0][0]).toContain("card=added");
  });

  test("xóa thẻ mặc định → bỏ token, đưa thẻ khác lên mặc định", async () => {
    const doc = card({ isDefault: true });
    doc.save = jest.fn().mockResolvedValue(doc);
    const other = card({ _id: "64b7f0c2a1b2c3d4e5f60712", isDefault: false });
    other.save = jest.fn().mockResolvedValue(other);
    const find = jest.spyOn(SavedCard, "findOne");
    find.mockReturnValueOnce({ select: () => Promise.resolve(doc) });
    find.mockReturnValueOnce({ sort: () => Promise.resolve(other) });
    const removeToken = jest.spyOn(vnpayToken, "removeToken").mockResolvedValue({ skipped: true });

    const res = mockRes();
    const next = jest.fn();
    await cardCtrl.remove(mockReq({ params: { id: CARD_ID } }), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(doc.status).toBe("REMOVED");
    expect(doc.token).not.toBe("tok_secret");
    expect(doc.isDefault).toBe(false);
    expect(other.isDefault).toBe(true);
    expect(removeToken.mock.calls[0][1].token).toBe("tok_secret");
  });

  test("xóa thẻ của người khác → 404", async () => {
    jest.spyOn(SavedCard, "findOne").mockReturnValue({ select: () => Promise.resolve(null) });
    const next = jest.fn();
    await cardCtrl.remove(mockReq({ params: { id: CARD_ID } }), mockRes(), next);
    expect(next.mock.calls[0][0].statusCode).toBe(404);
  });
});
