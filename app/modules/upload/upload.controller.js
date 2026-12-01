const AppError = require("../../core/errors/app-error");
const { ok } = require("../../core/http/response");
const storage = require("../../integrations/storage/local-disk");

exports.uploadImage = async (req, res) => {
  if (!req.file) throw AppError.of("UPLOAD_INVALID_FILE", "Vui lòng chọn 1 file hình ảnh để tải lên");
  return ok(res, { url: storage.publicUrl(req.file.filename), filename: req.file.filename }, { message: "Tải ảnh lên thành công!" });
};
