const express = require("express");
const controller = require("../controllers/dashboard.controller");
const validate = require("../middlewares/validate");
const { z } = require("../validators/common");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}/, "Ngày phải có dạng YYYY-MM-DD").optional();
const rangeQuery = z.object({ startDate: dateStr, endDate: dateStr });

router.use(protect, restrictTo("manager", "admin"));
router.get("/stats", validate({ query: rangeQuery }), controller.getStats);
router.get("/export-invoices", validate({ query: rangeQuery }), controller.exportReport);

module.exports = router;
