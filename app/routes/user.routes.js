const express = require("express");
const controller = require("../controllers/user.controller");
const schema = require("../validators/user.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

router.use(protect);

// Hồ sơ cá nhân
router.patch("/me", validate({ body: schema.updateMe }), controller.updateMe);
router.patch("/me/password", validate({ body: schema.changePassword }), controller.changePassword);
router.get("/me/favorites", controller.listFavorites);
router.post("/favorites/:dishId/toggle", validate({ params: schema.dishParams }), controller.toggleFavorite);

// Quản lý nhân sự & phân quyền
router.get("/staff-stats", restrictTo("admin", "manager"), controller.staffStats);
router.get("/customer-stats", restrictTo("admin", "manager"), controller.customerStats);
router.get("/", restrictTo("admin", "manager"), validate({ query: schema.listQuery }), controller.list);
router.post("/", restrictTo("admin"), validate({ body: schema.createStaff }), controller.createStaff);
router.patch("/:id/reset-password", restrictTo("admin"), validate({ params: schema.idParams, body: schema.resetPassword }), controller.resetPassword);
router.patch("/:id", restrictTo("admin"), validate({ params: schema.idParams, body: schema.updateByAdmin }), controller.updateByAdmin);
router.delete("/:id", restrictTo("admin"), validate({ params: schema.idParams }), controller.remove);

module.exports = router;
