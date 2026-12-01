// POST /internal/tick (Authorization: Bearer <CRON_SECRET>)
const express = require("express");
const cronSecret = require("../middlewares/cron-secret");
const controller = require("../controllers/internal.controller");

const router = express.Router();

router.post("/tick", cronSecret, controller.tick);

module.exports = router;
