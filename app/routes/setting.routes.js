const express = require("express");
const controller = require("../controllers/setting.controller");
const validate = require("../middlewares/validate");
const { z } = require("../validators/common");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

router.get("/", controller.get);

// Schema Mongoose của RestaurantSetting đã ràng buộc từng trường; ở đây chỉ chặn body không phải object
router.patch("/", protect, restrictTo("admin"), validate({ body: z.object({}).passthrough() }), controller.update);

module.exports = router;
