const express = require("express");
const controller = require("../controllers/area.controller");
const schema = require("../validators/area.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

// Công khai: ai cũng xem được danh sách khu vực
router.get("/", controller.list);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: schema.createArea }), controller.create);
router.patch("/:id", validate({ params: schema.idParams, body: schema.updateArea }), controller.update);
router.delete("/:id", validate({ params: schema.idParams }), controller.remove);

module.exports = router;
