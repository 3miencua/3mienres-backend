// Ghi nhận kết quả từ cổng thanh toán (VNPay / MoMo) đã được xác thực chữ ký.
// Gọi lặp lại bao nhiêu lần cũng cho cùng kết quả (callback trình duyệt và IPN có thể về cùng lúc).
//
// Kết quả: { status: "ok" | "already" | "failed" | "not_found" | "amount_mismatch", payment?, doc?, refundRequired? }
const Payment = require("./payment.model");
const SavedCard = require("./saved-card.model");
const Reservation = require("../reservation/reservation.model");
const Invoice = require("../invoice/invoice.model");
const DiningSession = require("../dining-session/dining-session.model");
const invoiceService = require("../invoice/invoice.service");
const notifier = require("../../integrations/email/notifier");
const vnpayToken = require("../../integrations/vnpay/vnpay-token");
const { parsePaymentRef } = require("./payment-ref");
const { emitEvent } = require("../../core/realtime/socket");

const PAYABLE_STATUSES = ["PENDING", "CONFIRMED"];

const amountMatches = (expected, paid) => Number.isFinite(paid) && Math.round(Number(expected) || 0) === Math.round(paid);
const isPaid = (result) => Boolean(result) && (result.status === "ok" || result.status === "already");

async function settle(payment, paidAmount, gatewayTxnId, raw) {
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
    return { status: "ok", payment: claimed, doc: await Reservation.findById(claimed.refId), refundRequired: true };
  }

  const confirmed = await Reservation.findOneAndUpdate({ _id: reservation._id, status: "PENDING" }, { status: "CONFIRMED" }, { new: true });
  const doc = confirmed || reservation;
  emitEvent("reservations:changed");
  try {
    notifier.notifyDepositConfirmed(doc);
  } catch (e) {
    /* thông báo lỗi không được làm hỏng việc ghi nhận tiền */
  }
  return { status: "ok", payment: claimed, doc };
}

/**
 * Ghi nhận theo mã tham chiếu (hóa đơn POS và link cọc tạo trước khi có bảng Payment).
 * Cập nhật có điều kiện "chưa PAID" trong 1 lệnh nguyên tử nên chỉ được xử lý 1 lần.
 */
async function applyByRef(kind, id, paidAmount) {
  const now = new Date();

  if (kind === "deposit") {
    const reservation = await Reservation.findById(id);
    if (!reservation) return { status: "not_found" };
    if (!amountMatches(reservation.depositAmount, paidAmount)) return { status: "amount_mismatch", doc: reservation };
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
    if (!amountMatches(invoice.finalAmount, paidAmount)) return { status: "amount_mismatch", doc: invoice };
    const updated = await Invoice.findOneAndUpdate(
      { _id: id, paymentStatus: { $ne: "PAID" } },
      { paymentStatus: "PAID", paidAt: now },
      { new: true },
    );
    if (!updated) return { status: "already", doc: invoice };

    const session = await DiningSession.findById(updated.diningSession).populate("reservation");
    if (session && session.status === "ACTIVE") await invoiceService.finalizeSession(session, updated.finalAmount);
    emitEvent("invoices:changed");
    return { status: "ok", doc: updated };
  }

  return { status: "not_found" };
}

/** Xử lý 1 kết quả cổng đã xác thực chữ ký. */
async function handleGatewayResult({ provider, txnRef, success, amount, gatewayTxnId, code, raw }) {
  const payment = await Payment.findOne({ txnRef });

  // Mã tham chiếu cũ / hóa đơn POS (không có bản ghi Payment)
  if (!payment) {
    if (!success) return { status: "failed" };
    const ref = parsePaymentRef(txnRef);
    return ref ? applyByRef(ref.kind, ref.id, amount) : { status: "not_found" };
  }
  if (payment.provider !== provider) return { status: "not_found", payment };

  if (!success) {
    await Payment.updateOne(
      { _id: payment._id, status: "INIT" },
      { status: "FAILED", failureReason: `gateway_code_${code}`, rawCallback: raw },
    );
    return { status: "failed", payment };
  }
  return settle(payment, amount, gatewayTxnId, raw);
}

/** Kết quả VNPay Token: ghi nhận tiền như cổng thường, rồi lưu thẻ nếu khách đã chọn "Lưu thẻ". */
async function handleTokenResult(params, isIpn) {
  const txStatus = params.vnp_transaction_status;
  const success = params.vnp_response_code === "00" && (isIpn ? txStatus === "00" : txStatus === undefined || txStatus === "00");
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
  if (success && p && p.saveCard && p.user && isPaid(result)) {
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

module.exports = { handleGatewayResult, handleTokenResult, applyByRef, isPaid };
