const express = require("express");
const controller = require("../controllers/takeaway.controller");
const validator = require("../validators/takeaway.validator");
const validate = require("../middlewares/validate");
const { optionalAuth } = require("../middlewares/auth");

const router = express.Router();

router.post("/", optionalAuth, validate({ body: validator.createTakeaway }), controller.create);
router.get("/track", controller.track);
router.post("/cancel", controller.cancelByGuest);

module.exports = router;