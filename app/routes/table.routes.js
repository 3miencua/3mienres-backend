const express = require("express");
const controller = require("../controllers/table.controller");
const schema = require("../validators/table.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

// Công khai: khách xem bàn trống khi đặt bàn, sơ đồ bàn
router.get("/availability", validate({ query: schema.availabilityQuery }), controller.checkAvailability);
router.get("/", validate({ query: schema.listQuery }), controller.list);
router.get("/:id", validate({ params: schema.idParams }), controller.getById);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: schema.createTable }), controller.create);
router.patch("/:id", validate({ params: schema.idParams, body: schema.updateTable }), controller.update);
router.delete("/:id", validate({ params: schema.idParams }), controller.remove);

module.exports = router;
