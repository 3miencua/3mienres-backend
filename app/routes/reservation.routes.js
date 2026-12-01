const express = require("express");
const controller = require("../controllers/reservation.controller");
const schema = require("../validators/reservation.validator");
const validate = require("../middlewares/validate");
const { protect, optionalProtect, restrictTo } = require("../middlewares/auth");

const router = express.Router();
const byId = (body) => validate(body ? { params: schema.idParams, body } : { params: schema.idParams });

// Công khai: đặt bàn (khách vãng lai hoặc đã đăng nhập) và tra cứu
router.post("/", optionalProtect, validate({ body: schema.createReservation }), controller.create);
router.get("/track/:code", validate({ params: schema.codeParams, query: schema.trackQuery }), controller.track);

router.use(protect);
router.get("/my-history", controller.listMine);
router.patch("/:id/cancel", byId(schema.reason), controller.cancel);
router.patch("/:id/reschedule", byId(schema.reschedule), controller.reschedule);
router.post("/:id/demo-confirm-deposit", byId(), controller.demoConfirmDeposit);

router.use(restrictTo("staff", "manager", "admin"));
router.get("/", validate({ query: schema.listQuery }), controller.list);
router.get("/check-availability", validate({ query: schema.availabilityQuery }), controller.checkAvailability);
router.post("/admin-create", validate({ body: schema.adminCreate }), controller.adminCreate);
router.post("/scan-no-show", controller.scanNoShow);
router.patch("/:id/assign-tables", byId(schema.assignTables), controller.assignTables);
router.patch("/:id/confirm-deposit", byId(schema.confirmDeposit), controller.confirmDeposit);
router.patch("/:id/approve-reschedule", byId(), controller.approveReschedule);
router.patch("/:id/reject-reschedule", byId(schema.reason), controller.rejectReschedule);
router.patch("/:id/admin-reschedule", byId(schema.adminReschedule), controller.adminReschedule);
router.patch("/:id/admin-cancel", byId(schema.reason), controller.adminCancel);
router.patch("/:id/no-show", byId(schema.reason), controller.markNoShow);

module.exports = router;
