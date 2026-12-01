const express = require("express");
const controller = require("../controllers/dish.controller");
const schema = require("../validators/dish.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

// Công khai: thực đơn, chi tiết món
router.get("/", validate({ query: schema.listQuery }), controller.list);
router.get("/slug/:slug", controller.getBySlug);
router.get("/:id", validate({ params: schema.idParams }), controller.getById);

router.use(protect);
// Nhân viên được bật/tắt nhanh hết món
router.patch("/:id/toggle-availability", restrictTo("staff", "manager", "admin"), validate({ params: schema.idParams }), controller.toggleAvailability);

router.use(restrictTo("manager", "admin"));
router.post("/", validate({ body: schema.createDish }), controller.create);
router.patch("/:id", validate({ params: schema.idParams, body: schema.updateDish }), controller.update);
router.delete("/:id", validate({ params: schema.idParams }), controller.remove);

module.exports = router;
