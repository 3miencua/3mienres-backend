// Khuôn response thành công dùng chung. Mọi key trong JSON là snake_case.
//
//   { "success": true, "message": "...", "data": ..., "meta": { "page": 1, ... } }
//
// `data` là chính tài nguyên (object hoặc mảng), không bọc thêm { reservation: ... }.
const { serialize } = require("./case");

function send(res, status, data, { message, meta } = {}) {
  const body = { success: true };
  if (message) body.message = message;
  body.data = serialize(data);
  if (meta) body.meta = serialize(meta);
  return res.status(status).json(body);
}

exports.ok = (res, data, opts) => send(res, 200, data, opts);
exports.created = (res, data, opts) => send(res, 201, data, opts);
exports.noContent = (res) => res.status(204).end();

// Danh sách có phân trang: meta = { page, limit, total, total_pages }
exports.paginated = (res, items, { page, limit, total }, opts = {}) =>
  send(res, 200, items, {
    ...opts,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 0, ...(opts.meta || {}) },
  });
