// Tiện ích tích hợp cổng thanh toán VNPay (tạo URL thanh toán & xác thực callback).
// Thuật toán ký HMAC-SHA512 theo chuẩn của VNPay.
const crypto = require("crypto");

// Sắp xếp & mã hóa key/value theo đúng quy tắc VNPay
function sortObject(obj) {
  const sorted = {};
  const keys = Object.keys(obj)
    .map((k) => encodeURIComponent(k))
    .sort();
  keys.forEach((encKey) => {
    const rawKey = decodeURIComponent(encKey);
    sorted[encKey] = encodeURIComponent(String(obj[rawKey])).replace(/%20/g, "+");
  });
  return sorted;
}

function stringify(sorted) {
  return Object.keys(sorted)
    .map((k) => `${k}=${sorted[k]}`)
    .join("&");
}

function formatDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

// Tạo URL thanh toán VNPay
// bankCode: VNPAYQR (quét QR) | VNBANK (thẻ ATM nội địa) | INTCARD (thẻ quốc tế); bỏ trống để khách tự chọn trên VNPay
exports.createPaymentUrl = (config, { amount, txnRef, orderInfo, orderType, ipAddr, returnUrl, expiresAt, bankCode }) => {
  const vnpParams = {
    vnp_Version: "2.1.0",
    vnp_Command: "pay",
    vnp_TmnCode: config.tmnCode,
    vnp_Locale: "vn",
    vnp_CurrCode: "VND",
    vnp_TxnRef: txnRef,
    vnp_OrderInfo: orderInfo,
    vnp_OrderType: orderType || "other",
    vnp_Amount: Math.round(amount) * 100, // VND nhân 100
    vnp_ReturnUrl: returnUrl || config.returnUrl,
    vnp_IpAddr: ipAddr || "127.0.0.1",
    vnp_CreateDate: formatDate(new Date()),
    ...(expiresAt ? { vnp_ExpireDate: formatDate(new Date(expiresAt)) } : {}),
    ...(bankCode ? { vnp_BankCode: bankCode } : {}),
  };

  const sorted = sortObject(vnpParams);
  const signData = stringify(sorted);
  const hmac = crypto.createHmac("sha512", config.hashSecret).update(Buffer.from(signData, "utf-8")).digest("hex");

  const query = `${stringify(sorted)}&vnp_SecureHash=${hmac}`;
  return `${config.url}?${query}`;
};

// Xác thực chữ ký callback/IPN trả về từ VNPay.
// VNPay chỉ ký các trường vnp_*, nên bỏ qua mọi tham số khác (vd. query tự gắn thêm vào returnUrl).
exports.verifyCallback = (config, queryParams) => {
  const secureHash = String(queryParams.vnp_SecureHash || "");
  const params = {};
  Object.keys(queryParams).forEach((k) => {
    if (k.startsWith("vnp_") && k !== "vnp_SecureHash" && k !== "vnp_SecureHashType") {
      params[k] = queryParams[k];
    }
  });

  const sorted = sortObject(params);
  const signData = stringify(sorted);
  const hmac = crypto.createHmac("sha512", config.hashSecret).update(Buffer.from(signData, "utf-8")).digest("hex");

  return safeEqual(hmac, secureHash.toLowerCase());
};

// Ký 1 bộ tham số theo chuẩn VNPay (sắp xếp key, mã hóa, HMAC-SHA512)
function sign(secret, params) {
  const signData = stringify(sortObject(params));
  return crypto.createHmac("sha512", secret || "").update(Buffer.from(signData, "utf-8")).digest("hex");
}

exports.sign = sign;
exports.formatDate = formatDate;
exports.sortObject = sortObject;
exports.stringify = stringify;
exports.safeEqual = (a, b) => safeEqual(a, b);

// So sánh chuỗi chống timing attack
function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}
