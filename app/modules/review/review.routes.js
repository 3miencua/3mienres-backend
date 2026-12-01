const express = require("express");
const controller = require("./review.controller");
const dto = require("./review.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

router.get("/dish/:dishId", validate({ params: dto.dishParams }), controller.listByDish);
router.post("/", protect, validate({ body: dto.createReview }), controller.upsert);

router.use(protect, restrictTo("manager", "admin"));
router.get("/stats", controller.stats);
router.get("/", validate({ query: dto.listQuery }), controller.list);
router.patch("/:id/reply", validate({ params: dto.idParams, body: dto.reply }), controller.reply);
router.patch("/:id/status", validate({ params: dto.idParams, body: dto.setStatus }), controller.setStatus);
router.delete("/:id", validate({ params: dto.idParams }), controller.remove);

module.exports = router;
