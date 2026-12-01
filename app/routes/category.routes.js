const express = require("express");
const controller = require("../controllers/category.controller");
const schema = require("../validators/category.validator");
const validate = require("../middlewares/validate");
const { protect, restrictTo } = require("../middlewares/auth");

const router = express.Router();

router.get("/", controller.list);
router.get("/slug/:slug", controller.getBySlug);

router.use(protect, restrictTo("manager", "admin"));
router.post("/", validate({ body: schema.createCategory }), controller.create);
router.patch("/:id", validate({ params: schema.idParams, body: schema.updateCategory }), controller.update);
router.delete("/:id", validate({ params: schema.idParams }), controller.remove);

module.exports = router;
