const express = require("express");
const controller = require("../controllers/order.controller");
const schema = require("../validators/order.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

// Khách tự gọi món qua QR bàn (công khai)
router.post("/guest", validate({ body: schema.createGuestOrder }), controller.createAsGuest);

router.use(protect, restrictTo("staff", "manager", "admin"));
router.post("/", validate({ body: schema.createOrder }), controller.create);
router.get("/kitchen", controller.listForKitchen);
router.get("/session/:sessionId", validate({ params: schema.sessionParams }), controller.listBySession);
router.patch("/:id/status", validate({ params: schema.idParams, body: schema.updateStatus }), controller.updateStatus);

module.exports = router;
