const express = require("express");
const controller = require("./dish.controller");
const dto = require("./dish.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

// Công khai: thực đơn, chi tiết món
router.get("/", validate({ query: dto.listQuery }), controller.list);
router.get("/slug/:slug", controller.getBySlug);
router.get("/:id", validate({ params: dto.idParams }), controller.getById);

router.use(protect);
// Nhân viên được bật/tắt nhanh hết món
router.patch("/:id/toggle-availability", restrictTo("staff", "manager", "admin"), validate({ params: dto.idParams }), controller.toggleAvailability);

router.use(restrictTo("manager", "admin"));
router.post("/", validate({ body: dto.createDish }), controller.create);
router.patch("/:id", validate({ params: dto.idParams, body: dto.updateDish }), controller.update);
router.delete("/:id", validate({ params: dto.idParams }), controller.remove);

module.exports = router;
