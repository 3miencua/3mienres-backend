const express = require("express");
const controller = require("./feedback.controller");
const dto = require("./feedback.dto");
const validate = require("../../core/middlewares/validate");
const { protect, optionalProtect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

// Khách vãng lai hoặc đã đăng nhập đều gửi được
router.post("/", optionalProtect, validate({ body: dto.createFeedback }), controller.create);

router.use(protect, restrictTo("manager", "admin"));
router.get("/stats", controller.stats);
router.get("/", validate({ query: dto.listQuery }), controller.list);
router.patch("/:id", validate({ params: dto.idParams, body: dto.updateStatus }), controller.updateStatus);
router.delete("/:id", validate({ params: dto.idParams }), controller.remove);

module.exports = router;
