const mongoose = require("mongoose");
const Reservation = require("../models/reservation.model");
const Invoice = require("../models/invoice.model");
const Payment = require("../models/payment.model");
const SavedCard = require("../models/saved-card.model");
const DiningSession = require("../models/dining-session.model");
const AppError = require("../app-error");
const config = require("../config");
const vnpay = require("../utils/vnpay");
const vnpayToken = require("../utils/vnpay-token");
const momo = require("../utils/momo");
const notifier = require("../utils/notifier");
const { buildPaymentRef, parsePaymentRef } = require("../utils/payment-ref");
const { emitEvent } = require("../socket");
const { finalizeInvoiceSession } = require("./invoice.controller");

const frontendUrl = config.frontendUrl || "http://localhost:5173";

const LINK_MINUTES = 15; // link thanh toán sống 15 phút (VNPay vnp_ExpireDate)
// Phương thức khách chọn → cổng + mã ngân hàng gửi VNPay (vnp_BankCode)
const METHODS = {
  VNPAY: { provider: "VNPAY", bankCode: null },
  VNPAY_QR: { provider: "VNPAY", bankCode: "VNPAYQR" },
  VNPAY_ATM: { provider: "VNPAY", bankCode: "VNBANK", cardType: "DOMESTIC" },
  VNPAY_INTCARD: { provider: "VNPAY", bankCode: "INTCARD", cardType: "INTERNATIONAL" },
  VNPAY_SAVED: { provider: "VNPAY", bankCode: null },
  MOMO: { provider: "MOMO", bankCode: null },
};
const KEY_RE = /^[A-Za-z0-9_-]{16,100}$/;
const PAYABLE_STATUSES = ["PENDING", "CONFIRMED"];
const STAFF_ROLES = ["staff", "manager", "admin"];

/* =========================================================
   1. Tạo thanh toán online cho tiền cọc đặt bàn
   POST /api/payments   header Idempotency-Key: <uuid>
   body { provider: "VNPAY"|"MOMO", reservationId }            (khách đã đăng nhập)
     hoặc { provider, code: "RES-…", phone: "09…" }            (khách đặt không cần tài khoản)

   Chống trả trùng theo 3 lớp:
   (1) Cùng Idempotency-Key → trả lại đúng Payment đã tạo, không gọi cổng lần 2 (bấm đúp, mạng chập chờn, F5).
   (2) Đơn còn link cùng cổng chưa hết hạn → dùng lại link đó (mở 2 tab, mất key).
   (3) Khi cổng báo về: cập nhật có điều kiện trên Payment rồi trên Reservation. Nếu khách vẫn trả 2 lần
       (vd. 1 lần VNPay, 1 lần MoMo), giao dịch về sau được ghi PAID + refundRequired để quản lý hoàn.
   ========================================================= */
exports.createPayment = async (req, res, next) => {
  try {
    const key = String(req.get("Idempotency-Key") || "");
    if (!KEY_RE.test(key)) {
      return next(new AppError("Thiếu hoặc sai header Idempotency-Key (16 đến 100 ký tự chữ, số, - hoặc _)", 400));
    }
    // Client mới gửi method; client cũ chỉ gửi provider (VNPAY | MOMO)
    const method = String(req.body.method || req.body.provider || "").toUpperCase();
    if (!METHODS[method]) return next(new AppError("Phương thức thanh toán không hợp lệ", 400));
    const { provider, bankCode, cardType } = METHODS[method];
    const tokenOn = Boolean(config.vnpay.tokenEnabled);

    // Thẻ đã lưu: chỉ chủ thẻ, đã đăng nhập, thẻ còn dùng được
    let card = null;
    if (method === "VNPAY_SAVED") {
      if (!tokenOn) return next(new AppError("Thanh toán bằng thẻ đã lưu chưa được bật", 503));
      if (!req.user) return next(new AppError("Vui lòng đăng nhập để dùng thẻ đã lưu", 401));
      if (!mongoose.isValidObjectId(req.body.cardId)) return next(new AppError("Không tìm thấy thẻ đã lưu", 404));
      card = await SavedCard.findOne({ _id: req.body.cardId, user: req.user._id, status: "ACTIVE" }).select("+token");
      if (!card) return next(new AppError("Không tìm thấy thẻ đã lưu", 404));
      if (card.tokenExpiresAt && card.tokenExpiresAt.getTime() < Date.now()) {
        return next(new AppError("Thẻ này đã hết hạn lưu, vui lòng chọn thẻ khác hoặc nhập lại thẻ", 409));
      }
    }
    // Lưu thẻ sau khi trả: chỉ với thẻ ATM / quốc tế, khách đã đăng nhập và dịch vụ Token đã bật
    const saveCard = Boolean(req.body.saveCard) && Boolean(cardType) && Boolean(req.user) && tokenOn;

    const reservation = await findOwnedReservation(req);
    const scope = { refType: "RESERVATION", refId: reservation._id };
    const intent = { provider, method, savedCard: card ? String(card._id) : null, saveCard };

    // (1) Gửi lại cùng khóa
    const replay = await Payment.findOne({ ...scope, idempotencyKey: key });
    if (replay) return replayPayment(res, next, replay, intent);

    if (reservation.depositStatus === "PAID") return next(new AppError("Đơn đặt bàn đã nộp cọc rồi", 409));
    if (!PAYABLE_STATUSES.includes(reservation.status)) {
      return next(new AppError("Đơn đặt bàn đã hủy hoặc đã kết thúc, không thể thanh toán", 409));
    }
    if (reservation.startAt && new Date(reservation.startAt).getTime() < Date.now()) {
      return next(new AppError("Đã quá giờ hẹn của đơn đặt bàn, không thể nộp cọc online", 409));
    }
    if (!(reservation.depositAmount > 0)) return next(new AppError("Đơn đặt bàn này không cần nộp cọc", 400));

    // (2) Link cùng cổng còn hạn ít nhất 1 phút
    const live = await Payment.findOne({
      ...scope,
      provider,
      method,
      savedCard: card ? card._id : null,
      saveCard,
      status: "INIT",
      payUrl: { $ne: null },
      amount: reservation.depositAmount,
      expiresAt: { $gt: new Date(Date.now() + 60 * 1000) },
    }).sort({ createdAt: -1 });
    if (live) return sendPayment(res, live, 200);

    const expiresAt = new Date(Date.now() + LINK_MINUTES * 60 * 1000);
    let payment;
    try {
      payment = await Payment.create({
        ...scope,
        purpose: "DEPOSIT",
        user: req.user ? req.user._id : reservation.user || null,
        provider,
        method,
        savedCard: card ? card._id : null,
        saveCard,
        amount: reservation.depositAmount,
        idempotencyKey: key,
        txnRef: buildPaymentRef("deposit", reservation._id),
        expiresAt,
      });
    } catch (err) {
      // Hai request cùng khóa chạy song song: request về sau đọc lại bản ghi request đầu đã tạo
      if (err && err.code === 11000) {
        const winner = await Payment.findOne({ ...scope, idempotencyKey: key });
        if (winner) return replayPayment(res, next, winner, intent);
      }
      throw err;
    }

    const orderInfo = `COC ${reservation.reservationCode}`;
    try {
      payment.payUrl = await buildPayUrl({ payment, method, bankCode, cardType, card, saveCard, orderInfo, expiresAt, req });
    } catch (err) {
      payment.status = "FAILED";
      payment.failureReason = `create_failed: ${err.message}`;
      await payment.save();
      return next(new AppError(`Chưa tạo được link ${provider === "VNPAY" ? "VNPay" : "MoMo"}, bạn thử lại hoặc chọn cổng khác`, 502));
    }
    await payment.save();
    if (card) await SavedCard.updateOne({ _id: card._id }, { lastUsedAt: new Date() });
    return sendPayment(res, payment, 201);
  } catch (error) {
    next(error);
  }
};

// GET /api/payments/:id — trang kết quả hỏi trạng thái (IPN có thể về chậm hơn trình duyệt)
exports.getPayment = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return next(new AppError("Không tìm thấy giao dịch", 404));
    const payment = await Payment.findById(req.params.id);
    if (!payment) return next(new AppError("Không tìm thấy giao dịch", 404));
    const reservation =
      payment.refType === "RESERVATION"
        ? await Reservation.findById(payment.refId).select("reservationCode startAt guestsCount depositStatus status")
        : null;
    res.status(200).json({
      status: "success",
      payment: {
        ...publicPayment(payment),
        reservation: reservation && {
          code: reservation.reservationCode,
          startAt: reservation.startAt,
          guestsCount: reservation.guestsCount,
          depositStatus: reservation.depositStatus,
          status: reservation.status,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/* =========================================================
   2. Kết quả từ cổng
   ========================================================= */

// Return URL VNPay — trình duyệt khách quay về. Vẫn ghi nhận (localhost không nhận được IPN),
// nhưng chỉ khi chữ ký hợp lệ và số tiền khớp. Ở production, IPN là nguồn tin cậy chính.
exports.vnpayCallback = async (req, res, next) => {
  try {
    const params = { ...req.query };
    const isValid = vnpay.verifyCallback(config.vnpay, params);
    const ref = isValid ? parsePaymentRef(params.vnp_TxnRef) : null;
    let result = null;
    if (ref) {
      result = await handleGatewayResult({
        provider: "VNPAY",
        txnRef: params.vnp_TxnRef,
        success: params.vnp_ResponseCode === "00" && (params.vnp_TransactionStatus === undefined || params.vnp_TransactionStatus === "00"),
        amount: Number(params.vnp_Amount) / 100,
        gatewayTxnId: params.vnp_TransactionNo,
        code: params.vnp_ResponseCode,
        raw: params,
      });
    }
    return redirectAfterPayment(res, ref, params.vnp_TxnRef, result);
  } catch (error) {
    next(error);
  }
};

// IPN VNPay (server-to-server), phản hồi theo chuẩn RspCode của VNPay
exports.vnpayIpn = async (req, res) => {
  try {
    const params = { ...req.query };
    if (!vnpay.verifyCallback(config.vnpay, params)) {
      return res.status(200).json({ RspCode: "97", Message: "Invalid signature" });
    }
    const ref = parsePaymentRef(params.vnp_TxnRef);
    if (!ref) return res.status(200).json({ RspCode: "01", Message: "Order not found" });

    const result = await handleGatewayResult({
      provider: "VNPAY",
      txnRef: params.vnp_TxnRef,
      success: params.vnp_ResponseCode === "00" && params.vnp_TransactionStatus === "00",
      amount: Number(params.vnp_Amount) / 100,
      gatewayTxnId: params.vnp_TransactionNo,
      code: params.vnp_ResponseCode,
      raw: params,
    });
    return res.status(200).json(IPN_RESPONSES[result.status] || IPN_RESPONSES.not_found);
  } catch (error) {
    return res.status(200).json({ RspCode: "99", Message: "Unknown error" });
  }
};

// Redirect MoMo sau khi thanh toán
exports.momoCallback = async (req, res, next) => {
  try {
    const params = { ...req.query };
    const isValid = momo.verifyResultSignature(config.momo, params);
    const ref = isValid ? parsePaymentRef(params.orderId) : null;
    let result = null;
    if (ref) {
      result = await handleGatewayResult({
        provider: "MOMO",
        txnRef: params.orderId,
        success: String(params.resultCode) === "0",
        amount: Number(params.amount),
        gatewayTxnId: params.transId,
        code: params.resultCode,
        raw: params,
      });
    }
    return redirectAfterPayment(res, ref, params.orderId, result);
  } catch (error) {
    next(error);
  }
};

// IPN MoMo (webhook)
exports.momoIpn = async (req, res, next) => {
  try {
    const params = { ...req.body };
    if (!momo.verifyResultSignature(config.momo, params)) {
      return res.status(400).json({ status: "error", message: "Chữ ký không hợp lệ" });
    }
    const ref = parsePaymentRef(params.orderId);
    if (ref) {
      const result = await handleGatewayResult({
        provider: "MOMO",
        txnRef: params.orderId,
        success: String(params.resultCode) === "0",
        amount: Number(params.amount),
        gatewayTxnId: params.transId,
        code: params.resultCode,
        raw: params,
      });
      if (result.status === "amount_mismatch") {
        return res.status(400).json({ status: "error", message: "Số tiền không khớp" });
      }
    }
    return res.status(204).send();
  } catch (error) {
    next(error);
  }
};

// VNPay Token (trả bằng thẻ đã lưu / trả và lưu thẻ): return URL trình duyệt
exports.vnpayTokenCallback = async (req, res, next) => {
  try {
    const params = { ...req.query };
    const isValid = vnpayToken.verify(config.vnpay, params);
    const ref = isValid ? parsePaymentRef(params.vnp_txn_ref) : null;
    const result = ref ? await handleTokenResult(params, false) : null;
    return redirectAfterPayment(res, ref, params.vnp_txn_ref, result);
  } catch (error) {
    next(error);
  }
};

// VNPay Token: IPN server-to-server
exports.vnpayTokenIpn = async (req, res) => {
  try {
    const params = { ...req.query };
    if (!vnpayToken.verify(config.vnpay, params)) {
      return res.status(200).json({ RspCode: "97", Message: "Invalid signature" });
    }
    if (!parsePaymentRef(params.vnp_txn_ref)) return res.status(200).json({ RspCode: "01", Message: "Order not found" });
    const result = await handleTokenResult(params, true);
    return res.status(200).json(IPN_RESPONSES[result.status] || IPN_RESPONSES.not_found);
  } catch (error) {
    return res.status(200).json({ RspCode: "99", Message: "Unknown error" });
  }
};

// Kết quả Token: ghi nhận tiền như cổng thường, rồi lưu thẻ nếu khách đã chọn "Lưu thẻ cho lần sau"
async function handleTokenResult(params, isIpn) {
  const txStatus = params.vnp_transaction_status;
  const success =
    params.vnp_response_code === "00" && (isIpn ? txStatus === "00" : txStatus === undefined || txStatus === "00");
  const result = await handleGatewayResult({
    provider: "VNPAY",
    txnRef: params.vnp_txn_ref,
    success,
    amount: Number(params.vnp_amount) / 100,
    gatewayTxnId: params.vnp_transaction_no,
    code: params.vnp_response_code,
    raw: params,
  });
  const p = result.payment;
  if (success && p && p.saveCard && p.user && (result.status === "ok" || result.status === "already")) {
    const card = vnpayToken.readCard(params);
    // Token phải được cấp cho đúng tài khoản đã tạo giao dịch
    if (card.token && String(params.vnp_app_user_id || "") === String(p.user)) {
      try {
        await SavedCard.upsertFromGateway(p.user, card);
      } catch (e) {
        /* lưu thẻ lỗi không ảnh hưởng tiền cọc đã nhận */
      }
    }
  }
  return result;
}

/* =========================================================
   Helpers
   ========================================================= */

const IPN_RESPONSES = {
  ok: { RspCode: "00", Message: "Confirm Success" },
  failed: { RspCode: "00", Message: "Confirm Success" },
  already: { RspCode: "02", Message: "Order already confirmed" },
  not_found: { RspCode: "01", Message: "Order not found" },
  amount_mismatch: { RspCode: "04", Message: "Invalid amount" },
};

// Tạo link trả tiền theo phương thức khách chọn
async function buildPayUrl({ payment, method, bankCode, cardType, card, saveCard, orderInfo, expiresAt, req }) {
  if (payment.provider === "MOMO") {
    return momo.createPaymentUrl(config.momo, {
      amount: payment.amount,
      orderId: payment.txnRef,
      orderInfo,
      redirectUrl: config.momo.redirectUrl,
      ipnUrl: config.momo.ipnUrl,
    });
  }
  if (method === "VNPAY_SAVED") {
    return vnpayToken.tokenPayUrl(config.vnpay, {
      appUserId: req.user._id,
      txnRef: payment.txnRef,
      amount: payment.amount,
      desc: orderInfo,
      token: card.token,
      ipAddr: req.ip,
    });
  }
  if (saveCard) {
    return vnpayToken.payAndCreateUrl(config.vnpay, {
      appUserId: req.user._id,
      txnRef: payment.txnRef,
      amount: payment.amount,
      desc: orderInfo,
      cardType: vnpayToken.CARD_TYPES[cardType],
      ipAddr: req.ip,
    });
  }
  return vnpay.createPaymentUrl(config.vnpay, {
    amount: payment.amount,
    txnRef: payment.txnRef,
    orderInfo,
    orderType: "deposit",
    ipAddr: req.ip,
    returnUrl: config.vnpay.returnUrl,
    expiresAt,
    bankCode,
  });
}

// Xử lý 1 kết quả cổng đã xác thực chữ ký. Gọi lặp lại bao nhiêu lần cũng cho cùng kết quả.
async function handleGatewayResult({ provider, txnRef, success, amount, gatewayTxnId, code, raw }) {
  const payment = await Payment.findOne({ txnRef });

  // Mã tham chiếu cũ / hóa đơn POS (không có bản ghi Payment): giữ cách xử lý trước đây
  if (!payment) {
    if (!success) return { status: "failed" };
    const ref = parsePaymentRef(txnRef);
    return ref ? applyPayment(ref.kind, ref.id, amount) : { status: "not_found" };
  }
  if (payment.provider !== provider) return { status: "not_found", payment };

  if (!success) {
    await Payment.updateOne(
      { _id: payment._id, status: "INIT" },
      { status: "FAILED", failureReason: `gateway_code_${code}`, rawCallback: raw },
    );
    return { status: "failed", payment };
  }
  return settlePayment(payment, amount, gatewayTxnId, raw);
}

async function settlePayment(payment, paidAmount, gatewayTxnId, raw) {
  if (payment.status === "PAID") return { status: "already", payment };
  if (!amountMatches(payment.amount, paidAmount)) {
    await Payment.updateOne(
      { _id: payment._id, status: { $ne: "PAID" } },
      { status: "FAILED", failureReason: `amount_mismatch: ${paidAmount}`, rawCallback: raw },
    );
    return { status: "amount_mismatch", payment };
  }

  const now = new Date();
  // Chỉ 1 trong các callback/IPN đến song song "giành" được bước này.
  // Link hết hạn / đã báo lỗi mà khách vẫn trả thành công thì vẫn ghi nhận, vì tiền đã bị trừ.
  const claimed = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $ne: "PAID" } },
    { status: "PAID", paidAt: now, gatewayTxnId: gatewayTxnId ? String(gatewayTxnId) : null, rawCallback: raw, failureReason: null },
    { new: true },
  );
  if (!claimed) return { status: "already", payment };

  if (claimed.refType !== "RESERVATION") return { status: "ok", payment: claimed };

  const reservation = await Reservation.findOneAndUpdate(
    { _id: claimed.refId, depositStatus: { $ne: "PAID" }, status: { $in: PAYABLE_STATUSES } },
    { depositStatus: "PAID", depositConfirmedAt: now, depositMethod: claimed.provider },
    { new: true },
  );

  if (!reservation) {
    // Đơn đã được cọc bằng giao dịch khác, hoặc đã hủy trong lúc khách đang trả → cần hoàn khoản này
    claimed.refundRequired = true;
    await claimed.save();
    emitEvent("payments:refund-required");
    const doc = await Reservation.findById(claimed.refId);
    return { status: "ok", payment: claimed, doc, refundRequired: true };
  }

  const confirmed = await Reservation.findOneAndUpdate(
    { _id: reservation._id, status: "PENDING" },
    { status: "CONFIRMED" },
    { new: true },
  );
  const doc = confirmed || reservation;
  emitEvent("reservations:changed");
  try {
    notifier.notifyDepositConfirmed(doc);
  } catch (e) {
    /* thông báo lỗi không được làm hỏng việc ghi nhận tiền */
  }
  return { status: "ok", payment: claimed, doc };
}

// Cách ghi nhận cũ theo mã tham chiếu (dùng cho hóa đơn POS và link cọc tạo trước khi có bảng Payment).
// Cập nhật có điều kiện "chưa PAID" trong 1 lệnh nguyên tử nên return URL và IPN đến cùng lúc
// cũng chỉ được xử lý 1 lần.
async function applyPayment(kind, id, paidAmount) {
  const now = new Date();

  if (kind === "deposit") {
    const reservation = await Reservation.findById(id);
    if (!reservation) return { status: "not_found" };
    if (!amountMatches(reservation.depositAmount, paidAmount)) {
      return { status: "amount_mismatch", doc: reservation };
    }
    const updated = await Reservation.findOneAndUpdate(
      { _id: id, depositStatus: { $ne: "PAID" } },
      { depositStatus: "PAID", depositConfirmedAt: now },
      { new: true },
    );
    if (!updated) return { status: "already", doc: reservation };
    emitEvent("reservations:changed");
    return { status: "ok", doc: updated };
  }

  if (kind === "invoice") {
    const invoice = await Invoice.findById(id);
    if (!invoice) return { status: "not_found" };
    if (!amountMatches(invoice.finalAmount, paidAmount)) {
      return { status: "amount_mismatch", doc: invoice };
    }
    const updated = await Invoice.findOneAndUpdate(
      { _id: id, paymentStatus: { $ne: "PAID" } },
      { paymentStatus: "PAID", paidAt: now },
      { new: true },
    );
    if (!updated) return { status: "already", doc: invoice };

    const session = await DiningSession.findById(updated.diningSession).populate("reservation");
    if (session && session.status === "ACTIVE") {
      await finalizeInvoiceSession(session, updated.finalAmount);
    }
    emitEvent("invoices:changed");
    return { status: "ok", doc: updated };
  }

  return { status: "not_found" };
}

// Khách chỉ được trả cho đơn của chính mình: đã đăng nhập thì đơn phải thuộc tài khoản đó,
// khách vãng lai thì phải khớp mã đơn + số điện thoại đã đặt.
async function findOwnedReservation(req) {
  const { reservationId, code, phone } = req.body;
  if (reservationId) {
    if (!req.user) throw new AppError("Vui lòng đăng nhập, hoặc gửi mã đơn kèm số điện thoại", 401);
    if (!mongoose.isValidObjectId(reservationId)) throw new AppError("Không tìm thấy đơn đặt bàn", 404);
    const reservation = await Reservation.findById(reservationId);
    if (!reservation) throw new AppError("Không tìm thấy đơn đặt bàn", 404);
    const isOwner = reservation.user && String(reservation.user) === String(req.user._id);
    if (!isOwner && !STAFF_ROLES.includes(req.user.role)) throw new AppError("Không tìm thấy đơn đặt bàn", 404);
    return reservation;
  }
  if (code && phone) {
    const reservation = await Reservation.findOne({ reservationCode: String(code).trim().toUpperCase() });
    if (!reservation || reservation.customerPhone !== String(phone).trim()) {
      throw new AppError("Mã đặt bàn hoặc số điện thoại không đúng", 404);
    }
    return reservation;
  }
  throw new AppError("Thiếu reservationId, hoặc mã đơn và số điện thoại", 400);
}

function replayPayment(res, next, payment, intent) {
  const sameIntent =
    payment.provider === intent.provider &&
    (payment.method || payment.provider) === intent.method &&
    String(payment.savedCard || "") === String(intent.savedCard || "") &&
    Boolean(payment.saveCard) === intent.saveCard;
  if (!sameIntent) {
    return next(new AppError("Idempotency-Key này đã dùng cho một yêu cầu khác. Hãy tạo khóa mới.", 422));
  }
  if (payment.status === "INIT" && !payment.payUrl) {
    return next(new AppError("Đang tạo link thanh toán, vui lòng chờ vài giây rồi thử lại", 409));
  }
  return sendPayment(res, payment, 200, true);
}

function sendPayment(res, payment, code, replayed = false) {
  if (replayed) res.set("Idempotent-Replayed", "true");
  return res.status(code).json({ status: "success", payment: publicPayment(payment) });
}

function publicPayment(p) {
  const expired = p.status === "INIT" && p.expiresAt && p.expiresAt.getTime() < Date.now();
  return {
    id: String(p._id),
    provider: p.provider,
    method: p.method || p.provider,
    amount: p.amount,
    status: expired ? "EXPIRED" : p.status,
    payUrl: p.status === "INIT" && !expired ? p.payUrl : null,
    expiresAt: p.expiresAt,
    paidAt: p.paidAt,
    refundRequired: Boolean(p.refundRequired),
  };
}

function amountMatches(expected, paid) {
  return Number.isFinite(paid) && Math.round(Number(expected) || 0) === Math.round(paid);
}

// Đưa trình duyệt khách về frontend sau thanh toán
async function redirectAfterPayment(res, ref, txnRef, result) {
  if (ref && ref.kind === "invoice") {
    const paid = result && (result.status === "ok" || result.status === "already") ? "1" : "0";
    return res.redirect(`${frontendUrl}/admin/pos?paid=${paid}`);
  }
  const payment = (result && result.payment) || (ref ? await Payment.findOne({ txnRef }).select("_id") : null);
  if (payment) return res.redirect(`${frontendUrl}/thanh-toan/ket-qua?id=${payment._id}`);
  if (ref && ref.kind === "deposit") {
    const paid = result && (result.status === "ok" || result.status === "already") ? "1" : "0";
    const code = result && result.doc ? result.doc.reservationCode : "";
    return res.redirect(`${frontendUrl}/tra-cuu?code=${encodeURIComponent(code || "")}&paid=${paid}`);
  }
  return res.redirect(`${frontendUrl}/thanh-toan/ket-qua`);
}

exports._applyPayment = applyPayment; // dùng cho test
exports._handleGatewayResult = handleGatewayResult; // dùng cho test
