const express = require("express");
const controller = require("./auth.controller");
const dto = require("./auth.dto");
const validate = require("../../core/middlewares/validate");
const sameOrigin = require("../../core/middlewares/same-origin");
const { protect } = require("../../core/middlewares/auth");

const router = express.Router();

router.post("/register", validate({ body: dto.register }), controller.register);
router.post("/login", validate({ body: dto.login }), controller.login);
router.post("/refresh", sameOrigin, controller.refresh);
router.get("/me", protect, controller.me);
router.post("/logout", sameOrigin, controller.logout);
router.post("/logout-all", protect, controller.logoutAll);

module.exports = router;
