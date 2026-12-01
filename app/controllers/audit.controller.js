const auditService = require("../services/audit.service");
const { ok } = require("../utils/response");

exports.list = async (req, res) => ok(res, await auditService.list(req.query));
