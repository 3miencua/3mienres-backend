const express = require("express");
const controller = require("./area.controller");
const dto = require("./area.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

// Công khai: ai cũng xem được danh sách khu vực
router.get("/", controller.list);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: dto.createArea }), controller.create);
router.patch("/:id", validate({ params: dto.idParams, body: dto.updateArea }), controller.update);
router.delete("/:id", validate({ params: dto.idParams }), controller.remove);

module.exports = router;
