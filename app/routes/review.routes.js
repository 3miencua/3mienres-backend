const express = require("express");
const controller = require("../controllers/review.controller");
const schema = require("../validators/review.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

router.get("/dish/:dishId", validate({ params: schema.dishParams }), controller.listByDish);
router.post("/", protect, validate({ body: schema.createReview }), controller.upsert);

router.use(protect, restrictTo("manager", "admin"));
router.get("/stats", controller.stats);
router.get("/", validate({ query: schema.listQuery }), controller.list);
router.patch("/:id/reply", validate({ params: schema.idParams, body: schema.reply }), controller.reply);
router.patch("/:id/status", validate({ params: schema.idParams, body: schema.setStatus }), controller.setStatus);
router.delete("/:id", validate({ params: schema.idParams }), controller.remove);

module.exports = router;
