const path = require("path");
const AppError = require("../errors/app-error");
const { ok } = require("../utils/response");
const r2 = require("../integrations/storage/r2");

const AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2MB

exports.createPresignedUrl = async (req, res) => {
  const { folder, region, name, contentType, size } = req.body;
  const key = r2.buildObjectKey({ folder, region, name, contentType, size });
  const data = await r2.createPresignedUploadUrl({ key, contentType });
  return ok.apply(res, data, { message: "Tao link upload R2 thanh cong" });
};

exports.createAvatarPresignedUrl = async (req, res) => {
  const { contentType, size } = req.body || {};
  const ext = r2.ALLOWED_TYPES[contentType];
  if (!ext) {
    throw AppError.of("UPLOAD_INVALID_FILE", "Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP");
  }
  if (!size || size <= 0 || size > AVATAR_MAX_BYTES) {
    throw AppError.of("UPLOAD_INVALID_FILE", "Ảnh đại diện tối đa 2MB");
  }
  const key = `avatars/custom/${req.user._id}-${Date.now()}${ext}`;
  const data = await r2.createPresignedUploadUrl({ key, contentType });
  return ok.apply(res, data, { message: "Tạo link upload avatar thành công" });
};
