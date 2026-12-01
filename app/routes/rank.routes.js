const express = require("express");
const controller = require("../controllers/rank.controller");
const schema = require("../validators/rank.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

router.get("/", controller.list);
router.get("/me", protect, controller.getMine);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: schema.createRank }), controller.create);
router.patch("/:id", validate({ params: schema.idParams, body: schema.updateRank }), controller.update);
router.delete("/:id", validate({ params: schema.idParams }), controller.remove);

module.exports = router;
