const express = require("express");
const controller = require("./voucher.controller");
const dto = require("./voucher.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

// Kiểm tra & tính giảm giá (công khai)
router.post("/validate", validate({ body: dto.validateVoucher }), controller.check);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: dto.createVoucher }), controller.create);
router.get("/", validate({ query: dto.listQuery }), controller.list);

module.exports = router;
