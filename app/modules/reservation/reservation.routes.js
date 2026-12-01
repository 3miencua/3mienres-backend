const express = require("express");
const controller = require("./reservation.controller");
const dto = require("./reservation.dto");
const validate = require("../../core/middlewares/validate");
const { protect, optionalProtect, restrictTo } = require("../../core/middlewares/auth");

const router = express.Router();
const byId = (body) => validate(body ? { params: dto.idParams, body } : { params: dto.idParams });

// Công khai: đặt bàn (khách vãng lai hoặc đã đăng nhập) và tra cứu
router.post("/", optionalProtect, validate({ body: dto.createReservation }), controller.create);
router.get("/track/:code", validate({ params: dto.codeParams, query: dto.trackQuery }), controller.track);

router.use(protect);
router.get("/my-history", controller.listMine);
router.patch("/:id/cancel", byId(dto.reason), controller.cancel);
router.patch("/:id/reschedule", byId(dto.reschedule), controller.reschedule);
router.post("/:id/demo-confirm-deposit", byId(), controller.demoConfirmDeposit);

router.use(restrictTo("staff", "manager", "admin"));
router.get("/", validate({ query: dto.listQuery }), controller.list);
router.get("/check-availability", validate({ query: dto.availabilityQuery }), controller.checkAvailability);
router.post("/admin-create", validate({ body: dto.adminCreate }), controller.adminCreate);
router.post("/scan-no-show", controller.scanNoShow);
router.patch("/:id/assign-tables", byId(dto.assignTables), controller.assignTables);
router.patch("/:id/confirm-deposit", byId(dto.confirmDeposit), controller.confirmDeposit);
router.patch("/:id/approve-reschedule", byId(), controller.approveReschedule);
router.patch("/:id/reject-reschedule", byId(dto.reason), controller.rejectReschedule);
router.patch("/:id/admin-reschedule", byId(dto.adminReschedule), controller.adminReschedule);
router.patch("/:id/admin-cancel", byId(dto.reason), controller.adminCancel);
router.patch("/:id/no-show", byId(dto.reason), controller.markNoShow);

module.exports = router;
