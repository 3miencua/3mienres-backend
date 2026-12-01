// Nhật ký thao tác (audit log).
const AuditLog = require("../models/audit-log.model");

/**
 * Ghi log kiểu fire-and-forget: không chặn luồng chính và không bao giờ ném lỗi.
 * @param {object|null} actor  Người thực hiện (req.user), null nếu là hệ thống/job
 */
exports.log = (actor, action, entity = "", entityId = "", details = {}) => {
  try {
    AuditLog.create({
      user: actor ? actor._id : null,
      userName: actor ? actor.name : "",
      userRole: actor ? actor.role : "",
      action,
      entity,
      entityId: entityId ? String(entityId) : "",
      details,
    }).catch(() => {});
  } catch {
    // bỏ qua lỗi ghi log
  }
};

exports.list = ({ limit = 100 } = {}) =>
  AuditLog.find()
    .sort({ createdAt: -1 })
    .limit(Math.min(Number(limit) || 100, 500));
