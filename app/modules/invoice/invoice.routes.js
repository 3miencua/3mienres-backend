const express = require("express");
const controller = require("./invoice.controller");
const dto = require("./invoice.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();
const staff = restrictTo("staff", "manager", "admin");

router.use(protect);

// Khách xem hóa đơn của chính mình; nhân viên xem được mọi hóa đơn
router.get("/my-invoices", validate({ query: dto.listQuery }), controller.listMine);
router.get("/:id/detail", validate({ params: dto.idParams }), controller.getDetail);

router.post("/", staff, validate({ body: dto.createInvoice }), controller.create);
router.get("/session/:sessionId", staff, validate({ params: dto.sessionParams }), controller.getBySession);
router.get("/", staff, validate({ query: dto.listQuery }), controller.list);

module.exports = router;
