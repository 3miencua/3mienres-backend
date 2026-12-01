const express = require("express");
const controller = require("./rank.controller");
const dto = require("./rank.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

router.get("/", controller.list);
router.get("/me", protect, controller.getMine);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: dto.createRank }), controller.create);
router.patch("/:id", validate({ params: dto.idParams, body: dto.updateRank }), controller.update);
router.delete("/:id", validate({ params: dto.idParams }), controller.remove);

module.exports = router;
