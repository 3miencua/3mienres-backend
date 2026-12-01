const express = require("express");
const controller = require("./user.controller");
const dto = require("./user.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

router.use(protect);

// Hồ sơ cá nhân
router.patch("/me", validate({ body: dto.updateMe }), controller.updateMe);
router.patch("/me/password", validate({ body: dto.changePassword }), controller.changePassword);
router.get("/me/favorites", controller.listFavorites);
router.post("/favorites/:dishId/toggle", validate({ params: dto.dishParams }), controller.toggleFavorite);

// Quản lý nhân sự & phân quyền
router.get("/staff-stats", restrictTo("admin", "manager"), controller.staffStats);
router.get("/customer-stats", restrictTo("admin", "manager"), controller.customerStats);
router.get("/", restrictTo("admin", "manager"), validate({ query: dto.listQuery }), controller.list);
router.post("/", restrictTo("admin"), validate({ body: dto.createStaff }), controller.createStaff);
router.patch("/:id/reset-password", restrictTo("admin"), validate({ params: dto.idParams, body: dto.resetPassword }), controller.resetPassword);
router.patch("/:id", restrictTo("admin"), validate({ params: dto.idParams, body: dto.updateByAdmin }), controller.updateByAdmin);
router.delete("/:id", restrictTo("admin"), validate({ params: dto.idParams }), controller.remove);

module.exports = router;
