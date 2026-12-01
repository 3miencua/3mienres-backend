const auditService = require("./audit.service");
const { ok } = require("../../core/http/response");

exports.list = async (req, res) => ok(res, await auditService.list(req.query));
