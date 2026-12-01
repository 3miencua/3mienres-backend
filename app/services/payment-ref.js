// Mã tham chiếu giao dịch gửi sang cổng thanh toán (VNPay vnp_TxnRef / MoMo orderId).
// Mã này nằm trong phần dữ liệu được cổng thanh toán ký, nên server có thể tin loại giao dịch
// và ID đối tượng lấy ra từ đây — khác với tham số query tự gắn vào returnUrl (client sửa được).
//
// Định dạng: <D|I>-<ObjectId 24 hex>-<timestamp>
//   D = tiền cọc đặt bàn (Reservation), I = hóa đơn (Invoice)

const KIND_TO_PREFIX = { deposit: "D", invoice: "I" };
const PREFIX_TO_KIND = { D: "deposit", I: "invoice" };

exports.buildPaymentRef = (kind, id) => {
  const prefix = KIND_TO_PREFIX[kind];
  if (!prefix) throw new Error(`Loại thanh toán không hợp lệ: ${kind}`);
  return `${prefix}-${String(id)}-${Date.now()}`;
};

exports.parsePaymentRef = (ref) => {
  const match = /^([DI])-([a-fA-F0-9]{24})-\d+$/.exec(String(ref || ""));
  if (!match) return null;
  return { kind: PREFIX_TO_KIND[match[1]], id: match[2] };
};
