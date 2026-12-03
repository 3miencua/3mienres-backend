// Gắn router của từng tài nguyên dưới /api.
const express = require("express");

const router = express.Router();

router.use("/auth", require("./auth.routes"));
router.use("/users", require("./user.routes"));
router.use("/areas", require("./area.routes"));
router.use("/tables", require("./table.routes"));
router.use("/table-connections", require("./table-connection.routes"));
router.use("/reservations", require("./reservation.routes"));
router.use("/dining-sessions", require("./dining-session.routes"));
router.use("/categories", require("./category.routes"));
router.use("/dishes", require("./dish.routes"));
router.use("/orders", require("./order.routes"));
router.use("/invoices", require("./invoice.routes"));
router.use("/payments", require("./payment.routes"));
router.use("/payment-methods", require("./payment-method.routes"));
router.use("/vouchers", require("./voucher.routes"));
router.use("/reviews", require("./review.routes"));
router.use("/feedbacks", require("./feedback.routes"));
router.use("/ranks", require("./rank.routes"));
router.use("/uploads", require("./upload.routes"));
router.use("/upload", require("./upload.routes")); // đường dẫn cũ, giữ để tương thích
router.use("/settings", require("./setting.routes"));
router.use("/dashboard", require("./dashboard.routes"));
router.use("/audit-logs", require("./audit.routes"));
router.use("/set-menus", require("./set-menu.routes"));
router.use("/takeaway", require("./takeaway.routes"));

module.exports = router;
