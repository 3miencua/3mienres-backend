const express = require("express");
const ctrl = require("../controllers/payment-method.controller");
const { protect } = require("../utils/auth");

const router = express.Router();

// VNPay gọi về sau khi khách lưu thẻ (không có access token, xác thực bằng chữ ký)
router.get("/vnpay/callback", ctrl.addCardCallback);

router.use(protect);
router.get("/", ctrl.listMine);
router.post("/vnpay", ctrl.startAddCard);
router.patch("/:id/default", ctrl.setDefault);
router.delete("/:id", ctrl.remove);

module.exports = router;
