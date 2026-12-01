const express = require("express");
const controller = require("./table.controller");
const dto = require("./table.dto");
const validate = require("../../core/middlewares/validate");
const { protect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();

router.get("/", controller.listConnections);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: dto.createConnection }), controller.createConnection);
router.patch("/:id", validate({ params: dto.idParams, body: dto.updateConnection }), controller.updateConnection);
router.delete("/:id", validate({ params: dto.idParams }), controller.removeConnection);

module.exports = router;
