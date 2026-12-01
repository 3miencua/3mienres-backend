// validate(schemas): kiểm tra body / query / params bằng zod trước khi vào controller.
// Dữ liệu đã được middleware request-case đổi sang camelCase, nên schema viết bằng camelCase.
// Kết quả hợp lệ (đã ép kiểu, bỏ trường lạ) ghi đè lại req.body / req.query / req.params.
const AppError = require("../errors/app-error");
const { toSnake } = require("../utils/case");

const setReq = (req, key, value) =>
  Object.defineProperty(req, key, { value, writable: true, configurable: true, enumerable: true });

module.exports = (schemas) => (req, res, next) => {
  const details = [];
  for (const part of ["params", "query", "body"]) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (result.success) {
      setReq(req, part, result.data);
    } else {
      for (const issue of result.error.issues) {
        details.push({
          field: issue.path.map((p) => (typeof p === "string" ? toSnake(p) : p)).join(".") || part,
          message: issue.message,
        });
      }
    }
  }
  if (details.length) return next(AppError.of("VALIDATION_ERROR", details[0].message, details));
  return next();
};
