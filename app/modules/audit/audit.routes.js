const express = require("express");
const controller = require("./audit.controller");
const validate = require("../../core/middlewares/validate");
const { z } = require("../../core/validation/common");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

router.get(
  "/",
  protect,
  restrictTo("admin"),
  validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(500).optional() }) }),
  controller.list,
);

module.exports = router;
