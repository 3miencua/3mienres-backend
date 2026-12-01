const express = require("express");
const controller = require("./order.controller");
const dto = require("./order.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

// Khách tự gọi món qua QR bàn (công khai)
router.post("/guest", validate({ body: dto.createGuestOrder }), controller.createAsGuest);

router.use(protect, restrictTo("staff", "manager", "admin"));
router.post("/", validate({ body: dto.createOrder }), controller.create);
router.get("/kitchen", controller.listForKitchen);
router.get("/session/:sessionId", validate({ params: dto.sessionParams }), controller.listBySession);
router.patch("/:id/status", validate({ params: dto.idParams, body: dto.updateStatus }), controller.updateStatus);

module.exports = router;
