const express = require("express");
const controller = require("../controllers/invoice.controller");
const schema = require("../validators/invoice.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();
const staff = restrictTo("staff", "manager", "admin");

router.use(protect);

// Khách xem hóa đơn của chính mình; nhân viên xem được mọi hóa đơn
router.get("/my-invoices", validate({ query: schema.listQuery }), controller.listMine);
router.get("/:id/detail", validate({ params: schema.idParams }), controller.getDetail);

router.post("/", staff, validate({ body: schema.createInvoice }), controller.create);
router.get("/session/:sessionId", staff, validate({ params: schema.sessionParams }), controller.getBySession);
router.get("/", staff, validate({ query: schema.listQuery }), controller.list);

module.exports = router;
