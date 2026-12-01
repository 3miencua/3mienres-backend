const AppError = require("../errors/app-error");
const { ok } = require("../utils/response");
const r2 = require("../integrations/storage/r2");

exports.createPresignedUrl = async (req, res) => {
  const { folder, region, name, contentType, size } = req.body;
  const key = r2.buildObjectKey({ folder, region, name, contentType, size });
  const data = await r2.createPresignedUploadUrl({ key, contentType });
  return ok.apply(res, data, { message: "Tao link upload R2 thanh cong" });
};
