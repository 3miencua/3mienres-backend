const express = require("express");
const controller = require("../controllers/audit.controller");
const validate = require("../middlewares/validate");
const { z } = require("../validators/common");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

router.get(
  "/",
  protect,
  restrictTo("admin"),
  validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(500).optional() }) }),
  controller.list,
);

module.exports = router;
