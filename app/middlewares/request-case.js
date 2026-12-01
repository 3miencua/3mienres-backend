// API nhận JSON snake_case; trong code dùng camelCase.
// Middleware này đổi key của req.body và req.query sang camelCase một lần ở cửa vào.
// (Express 5: req.query là getter chỉ đọc nên phải định nghĩa lại thuộc tính.)
const { camelizeKeys } = require("../utils/case");

module.exports = (req, res, next) => {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    req.body = camelizeKeys(req.body);
  }
  const query = camelizeKeys({ ...req.query });
  Object.defineProperty(req, "query", { value: query, writable: true, configurable: true, enumerable: true });
  next();
};
