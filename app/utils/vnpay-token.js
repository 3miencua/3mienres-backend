// Dịch vụ Token của VNPay: lưu thẻ của khách thành 1 mã token, lần sau trả bằng token đó.
// Số thẻ đầy đủ chỉ được nhập trên trang VNPay; server mình chỉ nhận token + số thẻ đã che.
//
// Lệnh (vnp_command): token_create (lưu thẻ), pay_and_create (trả và lưu thẻ), token_pay (trả bằng thẻ đã lưu),
// token_remove (xóa thẻ). Tham số viết kiểu snake_case, ký HMAC-SHA512 như cổng thường.
// LƯU Ý: VNPay gửi tài liệu Token chính thức sau khi đăng ký dịch vụ. Khi có, đối chiếu tên tham số,
// URL và cách ký ở file này — mọi chi tiết giao thức Token chỉ nằm ở đây.
const vnpay = require("./vnpay");

const CARD_TYPES = { DOMESTIC: "01", INTERNATIONAL: "02" };

function baseParams(config, command, { appUserId, txnRef, desc, ipAddr, returnUrl, cancelUrl }) {
  return {
    vnp_version: "2.1.0",
    vnp_command: command,
    vnp_tmn_code: config.tmnCode,
    vnp_app_user_id: String(appUserId),
    vnp_txn_ref: txnRef,
    vnp_txn_desc: desc,
    vnp_locale: "vn",
    vnp_ip_addr: ipAddr || "127.0.0.1",
    vnp_create_date: vnpay.formatDate(new Date()),
    vnp_return_url: returnUrl,
    vnp_cancel_url: cancelUrl || returnUrl,
  };
}

function buildUrl(base, config, params) {
  const sorted = vnpay.sortObject(params);
  return `${base}?${vnpay.stringify(sorted)}&vnp_secure_hash=${vnpay.sign(config.hashSecret, params)}`;
}

// Lưu thẻ mới (không trừ tiền)
exports.createTokenUrl = (config, { appUserId, txnRef, cardType, ipAddr }) =>
  buildUrl(config.tokenCreateUrl, config, {
    ...baseParams(config, "token_create", {
      appUserId,
      txnRef,
      desc: "Luu the thanh toan",
      ipAddr,
      returnUrl: config.tokenCardReturnUrl,
    }),
    vnp_card_type: cardType,
  });

// Trả tiền và lưu luôn thẻ vừa dùng
exports.payAndCreateUrl = (config, { appUserId, txnRef, amount, desc, cardType, ipAddr }) =>
  buildUrl(config.tokenPayUrl, config, {
    ...baseParams(config, "pay_and_create", { appUserId, txnRef, desc, ipAddr, returnUrl: config.tokenPayReturnUrl }),
    vnp_card_type: cardType,
    vnp_amount: Math.round(amount) * 100,
    vnp_curr_code: "VND",
    vnp_store_token: "1",
  });

// Trả bằng thẻ đã lưu (VNPay có thể vẫn hỏi OTP nên vẫn là 1 lần chuyển trang)
exports.tokenPayUrl = (config, { appUserId, txnRef, amount, desc, token, ipAddr }) =>
  buildUrl(config.tokenPayUrl, config, {
    ...baseParams(config, "token_pay", { appUserId, txnRef, desc, ipAddr, returnUrl: config.tokenPayReturnUrl }),
    vnp_token: token,
    vnp_amount: Math.round(amount) * 100,
    vnp_curr_code: "VND",
  });

// Báo VNPay hủy token. Chỉ chạy khi đã cấu hình VNPAY_TOKEN_REMOVE_URL; lỗi ở đây không chặn việc xóa thẻ phía mình.
exports.removeToken = async (config, { appUserId, token, txnRef, ipAddr }) => {
  if (!config.tokenRemoveUrl) return { skipped: true };
  const params = {
    ...baseParams(config, "token_remove", { appUserId, txnRef, desc: "Xoa the", ipAddr, returnUrl: config.tokenCardReturnUrl }),
    vnp_token: token,
  };
  const res = await fetch(buildUrl(config.tokenRemoveUrl, config, params), { method: "GET" });
  return { ok: res.ok, status: res.status };
};

// Xác thực chữ ký kết quả Token (return URL / IPN): chỉ các trường vnp_* được ký
exports.verify = (config, query) => {
  const hash = String(query.vnp_secure_hash || "").toLowerCase();
  const params = {};
  Object.keys(query).forEach((k) => {
    if (k.startsWith("vnp_") && k !== "vnp_secure_hash" && k !== "vnp_secure_hash_type") params[k] = query[k];
  });
  return hash.length > 0 && vnpay.safeEqual(vnpay.sign(config.hashSecret, params), hash);
};

// Đọc thông tin thẻ VNPay trả về. vnp_card_number là số đã che (vd. 970419xxxxxx1234).
exports.readCard = (query) => {
  const masked = String(query.vnp_card_number || "");
  const digits = masked.replace(/\D/g, "");
  return {
    token: query.vnp_token ? String(query.vnp_token) : null,
    last4: digits.slice(-4) || null,
    bin: /^\d{6}/.test(masked) ? masked.slice(0, 6) : null,
    maskedNumber: masked || null,
    bankCode: query.vnp_bank_code ? String(query.vnp_bank_code) : null,
    cardType: query.vnp_card_type === CARD_TYPES.INTERNATIONAL ? "INTERNATIONAL" : "DOMESTIC",
    tokenExpiresAt: parseExpDate(query.vnp_token_exp_date),
  };
};

// vnp_token_exp_date dạng yyyyMM hoặc yyyyMMdd... → ngày cuối tháng hết hạn
function parseExpDate(v) {
  const s = String(v || "");
  if (!/^\d{6}/.test(s)) return null;
  return new Date(Number(s.slice(0, 4)), Number(s.slice(4, 6)), 0, 23, 59, 59);
}

exports.CARD_TYPES = CARD_TYPES;
