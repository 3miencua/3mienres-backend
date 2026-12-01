const express = require("express");
const controller = require("./category.controller");
const dto = require("./category.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

router.get("/", controller.list);
router.get("/slug/:slug", controller.getBySlug);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: dto.createCategory }), controller.create);
router.patch("/:id", validate({ params: dto.idParams, body: dto.updateCategory }), controller.update);
router.delete("/:id", validate({ params: dto.idParams }), controller.remove);

module.exports = router;
