const express = require("express");
const controller = require("../controllers/set-menu.controller");
const validator = require("../validators/set-menu.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

router.get("/", controller.list);
router.post("/", protect, restrictTo("manager", "admin"), validate({ body: validator.createSetMenu }), controller.create);
router.patch("/:id", protect, restrictTo("manager", "admin"), validate({ params: validator.idParams, body: validator.updateSetMenu }), controller.update);
router.delete("/:id", protect, restrictTo("manager", "admin"), validate({ params: validator.idParams }), controller.remove);

module.exports = router;