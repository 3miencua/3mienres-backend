const express = require("express");
const paymentController = require("../controllers/payment.controller");
const { optionalProtect } = require("../utils/auth");

const router = express.Router();

// Khách tạo thanh toán online cho tiền cọc (bắt buộc header Idempotency-Key).
// Khách đã đăng nhập gửi reservationId; khách vãng lai gửi mã đơn + số điện thoại.
router.post("/", optionalProtect, paymentController.createPayment);

// VNPay: return URL (trình duyệt) + IPN (server-to-server, khai báo trong trang merchant VNPay)
router.get("/vnpay/callback", paymentController.vnpayCallback);
router.get("/vnpay/ipn", paymentController.vnpayIpn);
// VNPay Token: trả bằng thẻ đã lưu, hoặc trả rồi lưu thẻ
router.get("/vnpay/token-callback", paymentController.vnpayTokenCallback);
router.get("/vnpay/token-ipn", paymentController.vnpayTokenIpn);

// MoMo: redirect (trình duyệt) + IPN (webhook)
router.get("/momo/callback", paymentController.momoCallback);
router.post("/momo/ipn", paymentController.momoIpn);

// Trạng thái 1 giao dịch cho trang kết quả (không trả thông tin cá nhân)
router.get("/:id", paymentController.getPayment);

module.exports = router;
