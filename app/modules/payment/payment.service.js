// Tạo thanh toán online cho tiền cọc đặt bàn.
//
// Chống trả trùng theo 3 lớp:
// (1) Cùng Idempotency-Key → trả lại đúng Payment đã tạo, không gọi cổng lần 2 (bấm đúp, mạng chập chờn, F5).
// (2) Đơn còn link cùng cổng chưa hết hạn → dùng lại link đó (mở 2 tab, mất key).
// (3) Khi cổng báo về (payment-settlement.service): cập nhật có điều kiện trên Payment rồi trên Reservation.
//     Khách vẫn trả 2 lần (vd. VNPay rồi MoMo) thì giao dịch về sau được ghi PAID + refundRequired để quản lý hoàn.
const mongoose = require("mongoose");
const Payment = require("./payment.model");
const SavedCard = require("./saved-card.model");
const Reservation = require("../reservation/reservation.model");
const AppError = require("../../core/errors/app-error");
const config = require("../../config");
const vnpay = require("../../integrations/vnpay/vnpay");
const vnpayToken = require("../../integrations/vnpay/vnpay-token");
const momo = require("../../integrations/momo/momo");
const { buildPaymentRef } = require("./payment-ref");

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

/** Thông tin giao dịch an toàn để trả cho trình duyệt (không có token, không có dữ liệu cá nhân). */
function toPublic(p) {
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
exports.toPublic = toPublic;

// Khách chỉ được trả cho đơn của chính mình: đã đăng nhập thì đơn phải thuộc tài khoản đó,
// khách vãng lai thì phải khớp mã đơn + số điện thoại đã đặt.
async function findOwnedReservation(actor, { reservationId, code, phone }) {
  if (reservationId) {
    if (!actor) throw AppError.of("AUTH_REQUIRED", "Vui lòng đăng nhập, hoặc gửi mã đơn kèm số điện thoại");
    if (!mongoose.isValidObjectId(reservationId)) throw AppError.of("RESERVATION_NOT_FOUND");
    const reservation = await Reservation.findById(reservationId);
    if (!reservation) throw AppError.of("RESERVATION_NOT_FOUND");
    const isOwner = reservation.user && String(reservation.user) === String(actor._id);
    if (!isOwner && !STAFF_ROLES.includes(actor.role)) throw AppError.of("RESERVATION_NOT_FOUND");
    return reservation;
  }
  if (code && phone) {
    const reservation = await Reservation.findOne({ reservationCode: String(code).trim().toUpperCase() });
    if (!reservation || reservation.customerPhone !== String(phone).trim()) {
      throw AppError.of("RESERVATION_NOT_FOUND", "Mã đặt bàn hoặc số điện thoại không đúng");
    }
    return reservation;
  }
  throw AppError.of("BAD_REQUEST", "Thiếu reservationId, hoặc mã đơn và số điện thoại");
}

async function findUsableCard(actor, cardId) {
  if (!config.vnpay.tokenEnabled) throw AppError.of("SERVICE_UNAVAILABLE", "Thanh toán bằng thẻ đã lưu chưa được bật");
  if (!actor) throw AppError.of("AUTH_REQUIRED", "Vui lòng đăng nhập để dùng thẻ đã lưu");
  if (!mongoose.isValidObjectId(cardId)) throw AppError.of("NOT_FOUND", "Không tìm thấy thẻ đã lưu");
  const card = await SavedCard.findOne({ _id: cardId, user: actor._id, status: "ACTIVE" }).select("+token");
  if (!card) throw AppError.of("NOT_FOUND", "Không tìm thấy thẻ đã lưu");
  if (card.tokenExpiresAt && card.tokenExpiresAt.getTime() < Date.now()) {
    throw AppError.of("CONFLICT", "Thẻ này đã hết hạn lưu, vui lòng chọn thẻ khác hoặc nhập lại thẻ");
  }
  return card;
}

// Gửi lại cùng khóa: chỉ hợp lệ khi đúng ý định ban đầu
function replay(payment, intent) {
  const sameIntent =
    payment.provider === intent.provider &&
    (payment.method || payment.provider) === intent.method &&
    String(payment.savedCard || "") === String(intent.savedCard || "") &&
    Boolean(payment.saveCard) === intent.saveCard;
  if (!sameIntent) {
    throw AppError.of("PAYMENT_IDEMPOTENCY_KEY_REUSED", "Idempotency-Key này đã dùng cho một yêu cầu khác. Hãy tạo khóa mới.");
  }
  if (payment.status === "INIT" && !payment.payUrl) {
    throw AppError.of("CONFLICT", "Đang tạo link thanh toán, vui lòng chờ vài giây rồi thử lại");
  }
  return { payment, created: false, replayed: true };
}

// Tạo link trả tiền theo phương thức khách chọn
function buildPayUrl({ payment, method, bankCode, cardType, card, saveCard, orderInfo, expiresAt, actor, ip }) {
  if (payment.provider === "MOMO") {
    return momo.createPaymentUrl(config.momo, {
      amount: payment.amount,
      orderId: payment.txnRef,
      orderInfo,
      redirectUrl: config.momo.redirectUrl,
      ipnUrl: config.momo.ipnUrl,
    });
  }
  const tokenArgs = { appUserId: actor && actor._id, txnRef: payment.txnRef, amount: payment.amount, desc: orderInfo, ipAddr: ip };
  if (method === "VNPAY_SAVED") return vnpayToken.tokenPayUrl(config.vnpay, { ...tokenArgs, token: card.token });
  if (saveCard) return vnpayToken.payAndCreateUrl(config.vnpay, { ...tokenArgs, cardType: vnpayToken.CARD_TYPES[cardType] });
  return vnpay.createPaymentUrl(config.vnpay, {
    amount: payment.amount,
    txnRef: payment.txnRef,
    orderInfo,
    orderType: "deposit",
    ipAddr: ip,
    returnUrl: config.vnpay.returnUrl,
    expiresAt,
    bankCode,
  });
}

/**
 * Tạo (hoặc dùng lại) giao dịch nộp cọc.
 * body: { method | provider, reservationId } hoặc { method, code, phone }; thêm cardId / saveCard cho thẻ.
 * Trả { payment, created, replayed }.
 */
exports.createDeposit = async ({ actor, idempotencyKey, body, ip }) => {
  const key = String(idempotencyKey || "");
  if (!KEY_RE.test(key)) {
    throw AppError.of("PAYMENT_IDEMPOTENCY_KEY_REQUIRED", "Thiếu hoặc sai header Idempotency-Key (16 đến 100 ký tự chữ, số, - hoặc _)");
  }
  // Client mới gửi method; client cũ chỉ gửi provider (VNPAY | MOMO)
  const method = String(body.method || body.provider || "").toUpperCase();
  if (!METHODS[method]) throw AppError.of("VALIDATION_ERROR", "Phương thức thanh toán không hợp lệ");
  const { provider, bankCode, cardType } = METHODS[method];

  const card = method === "VNPAY_SAVED" ? await findUsableCard(actor, body.cardId) : null;
  // Lưu thẻ sau khi trả: chỉ với thẻ ATM / quốc tế, khách đã đăng nhập và dịch vụ Token đã bật
  const saveCard = Boolean(body.saveCard) && Boolean(cardType) && Boolean(actor) && Boolean(config.vnpay.tokenEnabled);

  const reservation = await findOwnedReservation(actor, body);
  const scope = { refType: "RESERVATION", refId: reservation._id };
  const intent = { provider, method, savedCard: card ? String(card._id) : null, saveCard };

  // (1) Gửi lại cùng khóa
  const previous = await Payment.findOne({ ...scope, idempotencyKey: key });
  if (previous) return replay(previous, intent);

  if (reservation.depositStatus === "PAID") throw AppError.of("PAYMENT_ALREADY_PROCESSED", "Đơn đặt bàn đã nộp cọc rồi");
  if (!PAYABLE_STATUSES.includes(reservation.status)) {
    throw AppError.of("RESERVATION_INVALID_STATUS", "Đơn đặt bàn đã hủy hoặc đã kết thúc, không thể thanh toán");
  }
  if (reservation.startAt && new Date(reservation.startAt).getTime() < Date.now()) {
    throw AppError.of("RESERVATION_INVALID_STATUS", "Đã quá giờ hẹn của đơn đặt bàn, không thể nộp cọc online");
  }
  if (!(reservation.depositAmount > 0)) throw AppError.of("BAD_REQUEST", "Đơn đặt bàn này không cần nộp cọc");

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
  if (live) return { payment: live, created: false, replayed: false };

  const expiresAt = new Date(Date.now() + LINK_MINUTES * 60 * 1000);
  let payment;
  try {
    payment = await Payment.create({
      ...scope,
      purpose: "DEPOSIT",
      user: actor ? actor._id : reservation.user || null,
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
      if (winner) return replay(winner, intent);
    }
    throw err;
  }

  try {
    payment.payUrl = await buildPayUrl({
      payment,
      method,
      bankCode,
      cardType,
      card,
      saveCard,
      orderInfo: `COC ${reservation.reservationCode}`,
      expiresAt,
      actor,
      ip,
    });
  } catch (err) {
    payment.status = "FAILED";
    payment.failureReason = `create_failed: ${err.message}`;
    await payment.save();
    throw AppError.of(
      "PAYMENT_GATEWAY_ERROR",
      `Chưa tạo được link ${provider === "VNPAY" ? "VNPay" : "MoMo"}, bạn thử lại hoặc chọn cổng khác`,
    );
  }
  await payment.save();
  if (card) await SavedCard.updateOne({ _id: card._id }, { lastUsedAt: new Date() });
  return { payment, created: true, replayed: false };
};

/** Trạng thái 1 giao dịch cho trang kết quả (IPN có thể về chậm hơn trình duyệt). */
exports.getPublic = async (id) => {
  if (!mongoose.isValidObjectId(id)) throw AppError.of("PAYMENT_NOT_FOUND");
  const payment = await Payment.findById(id);
  if (!payment) throw AppError.of("PAYMENT_NOT_FOUND");
  const reservation =
    payment.refType === "RESERVATION"
      ? await Reservation.findById(payment.refId).select("reservationCode startAt guestsCount depositStatus status")
      : null;
  return {
    ...toPublic(payment),
    reservation: reservation && {
      code: reservation.reservationCode,
      startAt: reservation.startAt,
      guestsCount: reservation.guestsCount,
      depositStatus: reservation.depositStatus,
      status: reservation.status,
    },
  };
};
