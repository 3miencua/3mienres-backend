const express = require("express");
const controller = require("../controllers/table.controller");
const schema = require("../validators/table.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

router.get("/", controller.listConnections);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: schema.createConnection }), controller.createConnection);
router.patch("/:id", validate({ params: schema.idParams, body: schema.updateConnection }), controller.updateConnection);
router.delete("/:id", validate({ params: schema.idParams }), controller.removeConnection);

module.exports = router;
