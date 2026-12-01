const express = require("express");
const controller = require("../controllers/auth.controller");
const schema = require("../validators/auth.validator");
const validate = require("../middlewares/validate");
const sameOrigin = require("../middlewares/same-origin");
const { protect } = require("../middlewares/auth");

const router = express.Router();

router.post("/register", validate({ body: schema.register }), controller.register);
router.post("/login", validate({ body: schema.login }), controller.login);
router.post("/refresh", sameOrigin, controller.refresh);
router.get("/me", protect, controller.me);
router.post("/logout", sameOrigin, controller.logout);
router.post("/logout-all", protect, controller.logoutAll);

module.exports = router;
