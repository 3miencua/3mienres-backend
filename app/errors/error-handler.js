// Error handler tập trung: mọi lỗi (AppError, Mongoose, JWT, Multer, zod, lỗi lạ)
// đều trả về cùng một khuôn:
//
//   { "success": false, "error": { "code": "...", "message": "...", "details": [...] } }
const AppError = require("./app-error");
const { serialize, toSnake } = require("../utils/case");

// Đổi tên trường camelCase trong `details` sang snake_case cho khớp với JSON request FE gửi lên
const fieldToSnake = (path) => String(path).split(".").map(toSnake).join(".");

function normalize(err) {
  if (err instanceof AppError) return err;

  // Mongoose: id sai định dạng (vd. GET /dishes/abc)
  if (err.name === "CastError") {
    return AppError.of("INVALID_ID", `Giá trị không hợp lệ cho trường "${fieldToSnake(err.path)}"`, [
      { field: fieldToSnake(err.path), message: "Giá trị không hợp lệ" },
    ]);
  }

  // Mongoose: vi phạm ràng buộc schema
  if (err.name === "ValidationError" && err.errors) {
    const details = Object.values(err.errors).map((e) => ({ field: fieldToSnake(e.path), message: e.message }));
    return AppError.of("VALIDATION_ERROR", details[0]?.message, details);
  }

  // MongoDB: trùng unique index
  if (err.code === 11000) {
    const fields = Object.keys(err.keyValue || err.keyPattern || {}).map(fieldToSnake);
    return AppError.of(
      "DUPLICATE_VALUE",
      fields.length ? `Giá trị của "${fields.join(", ")}" đã tồn tại` : undefined,
      fields.map((f) => ({ field: f, message: "Giá trị đã tồn tại" })),
    );
  }

  // zod (trường hợp schema được gọi trực tiếp trong service)
  if (err.name === "ZodError") {
    const details = err.issues.map((i) => ({ field: i.path.map(fieldToSnake).join("."), message: i.message }));
    return AppError.of("VALIDATION_ERROR", details[0]?.message, details);
  }

  // JWT
  if (err.name === "TokenExpiredError") return AppError.of("AUTH_TOKEN_EXPIRED");
  if (err.name === "JsonWebTokenError" || err.name === "NotBeforeError") return AppError.of("AUTH_TOKEN_INVALID");

  // Multer
  if (err.name === "MulterError") {
    if (err.code === "LIMIT_FILE_SIZE") return AppError.of("UPLOAD_FILE_TOO_LARGE");
    return AppError.of("UPLOAD_INVALID_FILE", err.message);
  }

  // body-parser: JSON hỏng / quá lớn
  if (err.type === "entity.parse.failed") return AppError.of("BAD_REQUEST", "Body JSON không hợp lệ");
  if (err.type === "entity.too.large") return AppError.of("PAYLOAD_TOO_LARGE");

  // Lỗi có sẵn statusCode < 500 (vd. từ thư viện) thì giữ thông báo
  if (err.statusCode && err.statusCode < 500) return new AppError(err.message, err.statusCode);

  return null; // lỗi không lường trước
}

// eslint-disable-next-line no-unused-vars
module.exports = (err, req, res, next) => {
  const known = normalize(err);
  const isDev = process.env.NODE_ENV === "development";

  if (!known) {
    console.error("[UNHANDLED ERROR]", req.method, req.originalUrl, err);
  }

  const appErr = known || AppError.of("INTERNAL_ERROR");
  const body = {
    success: false,
    error: {
      code: appErr.code,
      message: appErr.message,
      ...(appErr.details !== undefined ? { details: serialize(appErr.details) } : {}),
      ...(isDev ? { stack: err.stack } : {}),
    },
  };
  return res.status(appErr.statusCode).json(body);
};

module.exports.normalize = normalize;
