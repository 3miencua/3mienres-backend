const express = require("express");
const controller = require("./upload.controller");
const storage = require("../../integrations/storage/local-disk");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

router.post("/", protect, restrictTo("staff", "manager", "admin"), storage.singleImage("image"), controller.uploadImage);

module.exports = router;
