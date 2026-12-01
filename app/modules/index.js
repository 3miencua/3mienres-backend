// Danh sách router của tất cả module, gắn dưới /api.
const express = require("express");

const router = express.Router();

router.use("/auth", require("./auth/auth.routes"));
router.use("/users", require("./user/user.routes"));
router.use("/areas", require("./area/area.routes"));
router.use("/tables", require("./table/table.routes"));
router.use("/table-connections", require("./table/table-connection.routes"));
router.use("/reservations", require("./reservation/reservation.routes"));
router.use("/dining-sessions", require("./dining-session/dining-session.routes"));
router.use("/categories", require("./category/category.routes"));
router.use("/dishes", require("./dish/dish.routes"));
router.use("/orders", require("./order/order.routes"));
router.use("/invoices", require("./invoice/invoice.routes"));
router.use("/payments", require("./payment/payment.routes"));
router.use("/payment-methods", require("./payment/payment-method.routes"));
router.use("/vouchers", require("./voucher/voucher.routes"));
router.use("/reviews", require("./review/review.routes"));
router.use("/feedbacks", require("./feedback/feedback.routes"));
router.use("/ranks", require("./rank/rank.routes"));
router.use("/uploads", require("./upload/upload.routes"));
router.use("/upload", require("./upload/upload.routes")); // đường dẫn cũ, giữ để tương thích
router.use("/settings", require("./setting/setting.routes"));
router.use("/dashboard", require("./dashboard/dashboard.routes"));
router.use("/audit-logs", require("./audit/audit.routes"));

module.exports = router;
