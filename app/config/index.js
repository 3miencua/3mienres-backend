const path = require("path");
const dotenv = require("dotenv");
dotenv.config({ path: path.join(__dirname, "../../.env") });

const config = {
  port: process.env.PORT || 3000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:5173",
  backendUrl: process.env.BACKEND_URL || "http://localhost:3000",
  // Cookie chứa refresh token (HttpOnly). Frontend & backend khác domain ở production
  // thì cần COOKIE_SAMESITE=none (bắt buộc kèm Secure/HTTPS).
  cookie: {
    secure: process.env.COOKIE_SECURE
      ? process.env.COOKIE_SECURE === "true"
      : process.env.NODE_ENV === "production",
    sameSite: process.env.COOKIE_SAMESITE || "lax",
  },
  // Cấu hình cổng thanh toán VNPay (điền TMN Code & Hash Secret thật để chạy live)
  vnpay: {
    tmnCode: process.env.VNPAY_TMN_CODE || "",
    hashSecret: process.env.VNPAY_HASH_SECRET || "",
    url: process.env.VNPAY_URL || "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
    returnUrl: process.env.VNPAY_RETURN_URL || "http://localhost:3000/api/payments/vnpay/callback",
    // Dịch vụ Token (lưu thẻ) — phải đăng ký riêng với VNPay. Đối chiếu các URL dưới với tài liệu
    // Token VNPay gửi kèm hợp đồng rồi mới bật VNPAY_TOKEN_ENABLED=true.
    tokenEnabled: process.env.VNPAY_TOKEN_ENABLED === "true",
    tokenCreateUrl: process.env.VNPAY_TOKEN_CREATE_URL || "https://sandbox.vnpayment.vn/token_ui/create-token.html",
    tokenPayUrl: process.env.VNPAY_TOKEN_PAY_URL || "https://sandbox.vnpayment.vn/token_ui/payment-token.html",
    tokenRemoveUrl: process.env.VNPAY_TOKEN_REMOVE_URL || "",
    tokenCardReturnUrl: process.env.VNPAY_TOKEN_CARD_RETURN_URL || "http://localhost:3000/api/payment-methods/vnpay/callback",
    tokenPayReturnUrl: process.env.VNPAY_TOKEN_PAY_RETURN_URL || "http://localhost:3000/api/payments/vnpay/token-callback",
  },
  // Cấu hình cổng thanh toán MoMo (điền Partner Code / Access Key / Secret Key thật để chạy live)
  momo: {
    partnerCode: process.env.MOMO_PARTNER_CODE || "",
    accessKey: process.env.MOMO_ACCESS_KEY || "",
    secretKey: process.env.MOMO_SECRET_KEY || "",
    url: process.env.MOMO_URL || "https://test-payment.momo.vn/v2/gateway/api/create",
    redirectUrl: process.env.MOMO_REDIRECT_URL || "http://localhost:3000/api/payments/momo/callback",
    ipnUrl: process.env.MOMO_IPN_URL || "http://localhost:3000/api/payments/momo/ipn",
  },
  r2: {
    accountId: process.env.R2_ACCOUNT_ID || "",
    accessKeyId: process.env.R2_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
    bucket: process.env.R2_BUCKET_NAME || "3mienres",
    assetBaseUrl: process.env.ASSET_BASE_URL || "",
  }
};

// Origin được phép gọi API kèm credentials (dùng chung cho CORS, Socket.io và kiểm tra CSRF)
config.allowedOrigins = [config.frontendUrl, /^http:\/\/localhost(:\d+)?$/];
config.isAllowedOrigin = (origin) =>
  config.allowedOrigins.some((o) => (o instanceof RegExp ? o.test(origin) : o === origin));

module.exports = config;
