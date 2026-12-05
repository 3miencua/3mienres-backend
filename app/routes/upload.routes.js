const express = require("express");
const controller = require("../controllers/upload.controller");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

router.post("/presign", protect, restrictTo("staff", "manager", "admin"), controller.createPresignedUrl);
router.post("/avatar/presign", protect, controller.createAvatarPresignedUrl);

module.exports = router;
