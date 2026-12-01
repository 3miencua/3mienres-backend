// Chuyển key giữa camelCase (trong code & DB) và snake_case (trong JSON của API).
// Chỉ đổi KEY, không đổi giá trị. Chỉ tách ở ranh giới chữ thường/số → chữ hoa ASCII,
// nên key dạng dữ liệu (mã bàn "T05", trạng thái "NO_SHOW", ObjectId hex, "Bắc") giữ nguyên.

const toSnake = (key) => {
  if (key === "_id") return "id";
  return key.replace(/([a-z0-9])([A-Z])/g, (_, a, b) => `${a}_${b.toLowerCase()}`);
};

const toCamel = (key) => key.replace(/([a-z0-9])_([a-z0-9])/g, (_, a, b) => a + b.toUpperCase());

const isPlainObject = (v) => v !== null && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;

// Đổi key đệ quy trên dữ liệu đã là JSON thuần (object / array / primitive).
function convertKeys(value, fn, { dropInternal = false } = {}) {
  if (Array.isArray(value)) return value.map((v) => convertKeys(v, fn, { dropInternal }));
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (dropInternal && k === "__v") continue;
    const nk = fn(k);
    // `_id` → `id`: không ghi đè nếu object đã có sẵn `id`
    if (k === "_id" && Object.prototype.hasOwnProperty.call(value, "id")) continue;
    out[nk] = convertKeys(v, fn, { dropInternal });
  }
  return out;
}

// Document Mongoose / ObjectId / Date → JSON thuần, rồi đổi key sang snake_case.
// Đi qua JSON.stringify để mọi kiểu đặc biệt (ObjectId, Date, Map, Decimal128) thành chuỗi trước khi đổi key.
const serialize = (data) => {
  if (data === undefined || data === null) return null;
  const plain = JSON.parse(JSON.stringify(data));
  return convertKeys(plain, toSnake, { dropInternal: true });
};

const camelizeKeys = (data) => convertKeys(data, toCamel);
const snakeizeKeys = (data) => convertKeys(data, toSnake);

module.exports = { toSnake, toCamel, serialize, camelizeKeys, snakeizeKeys };
