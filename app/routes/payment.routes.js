// Callback / IPN của VNPay, MoMo nằm ở app/webhooks (không qua rate limiter và không đổi key).
const express = require("express");
const controller = require("../controllers/payment.controller");
const { optionalProtect } = require("../middlewares/auth");

const router = express.Router();

// Khách tạo thanh toán online cho tiền cọc (bắt buộc header Idempotency-Key).
// Khách đã đăng nhập gửi reservation_id; khách vãng lai gửi mã đơn + số điện thoại.
router.post("/", optionalProtect, controller.create);

// Trạng thái 1 giao dịch cho trang kết quả (không trả thông tin cá nhân)
router.get("/:id", controller.getById);

module.exports = router;
