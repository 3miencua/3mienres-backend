// Endpoint do bên thứ ba gọi vào (cổng thanh toán). Gắn TRƯỚC body parser chung, rate limiter
// và bước đổi key snake→camel: tham số (vnp_TxnRef, vnp_SecureHash…) phải giữ nguyên để kiểm chữ ký.
//
// Mỗi endpoint có 2 đường dẫn:
//   /api/webhooks/...           — đường dẫn mới, dùng khi khai báo lại với cổng
//   /api/payments/..., /api/payment-methods/... — đường dẫn cũ đã khai báo trong trang merchant, giữ để tương thích
const express = require("express");
const h = require("../controllers/payment-webhook.controller");

const router = express.Router();
const momoJson = express.json({ limit: "100kb" });

const ROUTES = [
  ["get", "/vnpay/callback", h.vnpayReturn, ["/api/payments/vnpay/callback"]],
  ["get", "/vnpay/ipn", h.vnpayIpn, ["/api/payments/vnpay/ipn"]],
  ["get", "/vnpay/token-callback", h.vnpayTokenReturn, ["/api/payments/vnpay/token-callback"]],
  ["get", "/vnpay/token-ipn", h.vnpayTokenIpn, ["/api/payments/vnpay/token-ipn"]],
  ["get", "/vnpay/card-callback", h.vnpayCardReturn, ["/api/payment-methods/vnpay/callback"]],
  ["get", "/momo/callback", h.momoReturn, ["/api/payments/momo/callback"]],
  ["post", "/momo/ipn", [momoJson, h.momoIpn], ["/api/payments/momo/ipn"]],
];

for (const [method, path, handler, legacy] of ROUTES) {
  const handlers = Array.isArray(handler) ? handler : [handler];
  for (const p of [`/api/webhooks${path}`, ...legacy]) router[method](p, ...handlers);
}

module.exports = router;
