// Handler HTTP cho cổng thanh toán. Chỉ làm việc của tầng HTTP: kiểm chữ ký, đọc tham số theo
// định dạng từng cổng, gọi payment-settlement.service, rồi trả đúng định dạng cổng yêu cầu
// (VNPay: JSON RspCode; MoMo: 204) hoặc đưa trình duyệt khách về frontend.
const config = require("../config");
const vnpay = require("../integrations/vnpay/vnpay");
const vnpayToken = require("../integrations/vnpay/vnpay-token");
const momo = require("../integrations/momo/momo");
const Payment = require("../modules/payment/payment.model");
const settlement = require("../modules/payment/payment-settlement.service");
const cardService = require("../modules/payment/saved-card.service");
const { parsePaymentRef } = require("../modules/payment/payment-ref");

const frontendUrl = () => config.frontendUrl || "http://localhost:5173";

// Mã phản hồi IPN theo tài liệu VNPay
const VNPAY_IPN = {
  ok: { RspCode: "00", Message: "Confirm Success" },
  failed: { RspCode: "00", Message: "Confirm Success" },
  already: { RspCode: "02", Message: "Order already confirmed" },
  not_found: { RspCode: "01", Message: "Order not found" },
  amount_mismatch: { RspCode: "04", Message: "Invalid amount" },
  invalid_signature: { RspCode: "97", Message: "Invalid signature" },
  error: { RspCode: "99", Message: "Unknown error" },
};

const vnpayResult = (params, strict) => ({
  provider: "VNPAY",
  txnRef: params.vnp_TxnRef,
  success:
    params.vnp_ResponseCode === "00" &&
    (strict ? params.vnp_TransactionStatus === "00" : params.vnp_TransactionStatus === undefined || params.vnp_TransactionStatus === "00"),
  amount: Number(params.vnp_Amount) / 100,
  gatewayTxnId: params.vnp_TransactionNo,
  code: params.vnp_ResponseCode,
  raw: params,
});

const momoResult = (params) => ({
  provider: "MOMO",
  txnRef: params.orderId,
  success: String(params.resultCode) === "0",
  amount: Number(params.amount),
  gatewayTxnId: params.transId,
  code: params.resultCode,
  raw: params,
});

// Đưa trình duyệt khách về frontend sau thanh toán
async function redirectAfterPayment(res, ref, txnRef, result) {
  const base = frontendUrl();
  const paid = settlement.isPaid(result) ? "1" : "0";
  if (ref && ref.kind === "invoice") return res.redirect(`${base}/admin/pos?paid=${paid}`);

  const payment = (result && result.payment) || (ref ? await Payment.findOne({ txnRef }).select("_id") : null);
  if (payment) return res.redirect(`${base}/thanh-toan/ket-qua?id=${payment._id}`);
  if (ref && ref.kind === "deposit") {
    const code = result && result.doc ? result.doc.reservationCode : "";
    return res.redirect(`${base}/tra-cuu?code=${encodeURIComponent(code || "")}&paid=${paid}`);
  }
  return res.redirect(`${base}/thanh-toan/ket-qua`);
}

// IPN không bao giờ được ném lỗi ra ngoài: cổng cần nhận mã phản hồi để ngừng gọi lại
const ipnHandler = (fn) => async (req, res) => {
  try {
    return res.status(200).json(await fn(req));
  } catch (err) {
    console.error("[webhook] IPN lỗi:", err.message);
    return res.status(200).json(VNPAY_IPN.error);
  }
};

// --- VNPay ---

// Return URL: trình duyệt khách quay về. Vẫn ghi nhận (localhost không nhận được IPN),
// nhưng chỉ khi chữ ký hợp lệ và số tiền khớp. Ở production, IPN là nguồn tin cậy chính.
exports.vnpayReturn = async (req, res) => {
  const params = { ...req.query };
  const ref = vnpay.verifyCallback(config.vnpay, params) ? parsePaymentRef(params.vnp_TxnRef) : null;
  const result = ref ? await settlement.handleGatewayResult(vnpayResult(params, false)) : null;
  return redirectAfterPayment(res, ref, params.vnp_TxnRef, result);
};

exports.vnpayIpn = ipnHandler(async (req) => {
  const params = { ...req.query };
  if (!vnpay.verifyCallback(config.vnpay, params)) return VNPAY_IPN.invalid_signature;
  if (!parsePaymentRef(params.vnp_TxnRef)) return VNPAY_IPN.not_found;
  const result = await settlement.handleGatewayResult(vnpayResult(params, true));
  return VNPAY_IPN[result.status] || VNPAY_IPN.not_found;
});

// --- VNPay Token (trả bằng thẻ đã lưu / trả và lưu thẻ) ---

exports.vnpayTokenReturn = async (req, res) => {
  const params = { ...req.query };
  const ref = vnpayToken.verify(config.vnpay, params) ? parsePaymentRef(params.vnp_txn_ref) : null;
  const result = ref ? await settlement.handleTokenResult(params, false) : null;
  return redirectAfterPayment(res, ref, params.vnp_txn_ref, result);
};

exports.vnpayTokenIpn = ipnHandler(async (req) => {
  const params = { ...req.query };
  if (!vnpayToken.verify(config.vnpay, params)) return VNPAY_IPN.invalid_signature;
  if (!parsePaymentRef(params.vnp_txn_ref)) return VNPAY_IPN.not_found;
  const result = await settlement.handleTokenResult(params, true);
  return VNPAY_IPN[result.status] || VNPAY_IPN.not_found;
});

// VNPay đưa trình duyệt về sau khi khách lưu thẻ (không qua thanh toán)
exports.vnpayCardReturn = async (req, res) => {
  let outcome;
  try {
    outcome = await cardService.saveFromCallback({ ...req.query });
  } catch (err) {
    outcome = "failed";
  }
  return res.redirect(`${frontendUrl()}/ho-so?tab=payment&card=${outcome}`);
};

// --- MoMo ---

exports.momoReturn = async (req, res) => {
  const params = { ...req.query };
  const ref = momo.verifyResultSignature(config.momo, params) ? parsePaymentRef(params.orderId) : null;
  const result = ref ? await settlement.handleGatewayResult(momoResult(params)) : null;
  return redirectAfterPayment(res, ref, params.orderId, result);
};

exports.momoIpn = async (req, res) => {
  const params = { ...req.body };
  if (!momo.verifyResultSignature(config.momo, params)) {
    return res.status(400).json({ success: false, error: { code: "PAYMENT_INVALID_SIGNATURE", message: "Chữ ký không hợp lệ" } });
  }
  if (parsePaymentRef(params.orderId)) {
    const result = await settlement.handleGatewayResult(momoResult(params));
    if (result.status === "amount_mismatch") {
      return res.status(400).json({ success: false, error: { code: "PAYMENT_AMOUNT_MISMATCH", message: "Số tiền không khớp" } });
    }
  }
  return res.status(204).send();
};
