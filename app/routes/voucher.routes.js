const express = require("express");
const controller = require("../controllers/voucher.controller");
const schema = require("../validators/voucher.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

// Kiểm tra & tính giảm giá (công khai)
router.get("/public", controller.listPublic);
router.post("/validate", validate({ body: schema.validateVoucher }), controller.check);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: schema.createVoucher }), controller.create);
router.get("/", validate({ query: schema.listQuery }), controller.list);

module.exports = router;
