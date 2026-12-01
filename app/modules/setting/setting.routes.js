const express = require("express");
const controller = require("./setting.controller");
const validate = require("../../core/middlewares/validate");
const { z } = require("../../core/validation/common");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

router.get("/", controller.get);

// Schema Mongoose của RestaurantSetting đã ràng buộc từng trường; ở đây chỉ chặn body không phải object
router.patch("/", protect, restrictTo("admin"), validate({ body: z.object({}).passthrough() }), controller.update);

module.exports = router;
