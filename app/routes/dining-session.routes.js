const express = require("express");
const controller = require("../controllers/dining-session.controller");
const schema = require("../validators/dining-session.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();
const byId = (body) => validate(body ? { params: schema.idParams, body } : { params: schema.idParams });

// Check-in, mở bàn walk-in, đổi/gộp bàn: chỉ nhân viên / quản lý / admin
router.use(protect, restrictTo("staff", "manager", "admin"));

router.post("/check-in", validate({ body: schema.checkIn }), controller.checkIn);
router.post("/check-in-merge", validate({ body: schema.checkInMerge }), controller.checkInMerge);
router.post("/walk-in", validate({ body: schema.walkIn }), controller.walkIn);
router.get("/active", controller.listActive);
router.get("/overrun-alerts", controller.overrunAlerts);
router.patch("/:id/extend", byId(schema.extend), controller.extend);
router.patch("/:id/change-tables", byId(schema.changeTables), controller.changeTables);
router.post("/:id/merge", byId(schema.merge), controller.merge);
router.get("/:id", byId(), controller.getById);

module.exports = router;
