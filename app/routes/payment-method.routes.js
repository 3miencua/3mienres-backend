// Thẻ đã lưu của khách. Callback VNPay sau khi lưu thẻ nằm ở app/webhooks.
const express = require("express");
const controller = require("../controllers/payment.controller");
const validate = require("../middlewares/validate");
const { z, idParams } = require("../validators/common");
const { protect } = require("../middlewares/auth");

const router = express.Router();
const addCard = z.object({ cardType: z.enum(["DOMESTIC", "INTERNATIONAL"]).default("DOMESTIC") });

router.use(protect);
router.get("/", controller.listCards);
router.post("/vnpay", validate({ body: addCard }), controller.startAddCard);
router.patch("/:id/default", validate({ params: idParams }), controller.setDefaultCard);
router.delete("/:id", validate({ params: idParams }), controller.removeCard);

module.exports = router;
