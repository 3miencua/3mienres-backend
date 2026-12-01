const express = require("express");
const controller = require("./table.controller");
const dto = require("./table.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

// Công khai: khách xem bàn trống khi đặt bàn, sơ đồ bàn
router.get("/availability", validate({ query: dto.availabilityQuery }), controller.checkAvailability);
router.get("/", validate({ query: dto.listQuery }), controller.list);
router.get("/:id", validate({ params: dto.idParams }), controller.getById);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: dto.createTable }), controller.create);
router.patch("/:id", validate({ params: dto.idParams, body: dto.updateTable }), controller.update);
router.delete("/:id", validate({ params: dto.idParams }), controller.remove);

module.exports = router;
