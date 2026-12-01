const express = require("express");
const controller = require("./dining-session.controller");
const dto = require("./dining-session.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();
const byId = (body) => validate(body ? { params: dto.idParams, body } : { params: dto.idParams });

// Check-in, mở bàn walk-in, đổi/gộp bàn: chỉ nhân viên / quản lý / admin
router.use(protect, restrictTo("staff", "manager", "admin"));

router.post("/check-in", validate({ body: dto.checkIn }), controller.checkIn);
router.post("/check-in-merge", validate({ body: dto.checkInMerge }), controller.checkInMerge);
router.post("/walk-in", validate({ body: dto.walkIn }), controller.walkIn);
router.get("/active", controller.listActive);
router.get("/overrun-alerts", controller.overrunAlerts);
router.patch("/:id/extend", byId(dto.extend), controller.extend);
router.patch("/:id/change-tables", byId(dto.changeTables), controller.changeTables);
router.post("/:id/merge", byId(dto.merge), controller.merge);
router.get("/:id", byId(), controller.getById);

module.exports = router;
