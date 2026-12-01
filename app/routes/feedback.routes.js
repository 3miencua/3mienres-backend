const express = require("express");
const controller = require("../controllers/feedback.controller");
const schema = require("../validators/feedback.validator");
const validate = require("../middlewares/validate");
const { protect, optionalProtect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

// Khách vãng lai hoặc đã đăng nhập đều gửi được
router.post("/", optionalProtect, validate({ body: schema.createFeedback }), controller.create);

router.use(protect, restrictTo("manager", "admin"));
router.get("/stats", controller.stats);
router.get("/", validate({ query: schema.listQuery }), controller.list);
router.patch("/:id", validate({ params: schema.idParams, body: schema.updateStatus }), controller.updateStatus);
router.delete("/:id", validate({ params: schema.idParams }), controller.remove);

module.exports = router;
