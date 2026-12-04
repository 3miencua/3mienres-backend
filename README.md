# 🦀 3 Miền Cua — Backend API

Hệ thống Backend RESTful API, Realtime (Socket.io) và Serverless cho nền tảng nhà hàng **3 Miền Cua**, vận hành song song **2 kênh nghiệp vụ**:
- **Kênh A — Đặt bàn & Dùng bữa tại quán (`BK`):** Giữ bàn theo khung giờ 15 phút, đặt món trước, thu cọc online, check-in QR, POS & Bếp (KDS), hoàn tiền tự động 3 mức.
- **Kênh B — Mang đi & Giao hàng (`DH`):** Giỏ hàng riêng, tính phí giao theo khu vực (`DeliveryZone`), áp dụng voucher `FREESHIP`, theo dõi trạng thái đơn.

---

## 🏗️ Kiến trúc phân tầng (Layered Architecture)

```mermaid
flowchart LR
    R[Routes] --> V[Zod Validators]
    V --> C[Controllers]
    C --> S[Services & Policies]
    S --> M[Mongoose Models]
    S --> I[Integrations: R2 · Payment · Resend]
```

- **Routes (`app/routes/`):** Định tuyến API, gắn middleware xác thực (`protect`, `optionalProtect`, `restrictTo`) và rate limiter.
- **Validators (`app/validators/`):** Kiểm tra & chuẩn hóa DTO đầu vào bằng **Zod**.
- **Controllers (`app/controllers/`):** Nhận request, gọi Service, trả HTTP response thống nhất.
- **Services (`app/services/`):** Chứa toàn bộ business logic, State Machine, chính sách tính giá/hoàn tiền.
- **Models (`app/models/`):** Mongoose Schema với Soft Delete (`deletedAt`), Optimistic Locking (`__v`), TTL Index & Unique Index Lock.
- **Integrations (`app/integrations/`):** Cloudflare R2 (Presigned URLs), Cổng thanh toán (VNPay, MoMo, Registry đa cổng), Email Resend & `.ics`.

---

## ⚙️ Điểm nhấn Kỹ thuật (Enterprise Patterns)

| Kỹ thuật | Áp dụng trong hệ thống |
| :--- | :--- |
| **Soft Delete & Slug Release** | `SetMenu`, `Voucher` xóa mềm qua `deletedAt` và giải phóng `slug`/`code` để tái sử dụng. |
| **Optimistic Locking** | `SetMenu` bật `optimisticConcurrency: true` + kiểm tra `version` (`409 CONFLICT` khi sửa đè). |
| **Pessimistic / Unique Index Lock** | `TableSlot` khóa cặp `{ table, slotStart }`, `ReservationHold` tự hủy qua MongoDB TTL Index. |
| **Atomic State Lock & Idempotency** | `findOneAndUpdate` chuyển trạng thái nguyên tử chống Double Refund / trùng thanh toán; `idempotencyKey` cho Payment, Refund, Outbox. |
| **Bảo mật Webhook & OTP** | Verify chữ ký HMAC-SHA256 bằng `crypto.timingSafeEqual`; OTP 6 số băm SHA-256 + Pepper + Cooldown 60s + khóa tài khoản leo thang. |
| **Transactional Outbox & Quota Guard** | `EmailOutbox` xếp hàng theo `priority`, Exponential Backoff (`+1m → +5m → +15m`), giới hạn 100 mail/ngày. |
| **Serverless Ready (Vercel)** | Entrypoint `api/index.js`, `vercel.json`, và `global.__mongooseCache` tái sử dụng kết nối MongoDB Atlas. |

---

## 🛠️ Công nghệ & Thư mục chính

- **Runtime & Framework:** Node.js, Express 5, Mongoose 9, Zod, Socket.io, JWT, Bcryptjs
- **Storage & Email:** AWS SDK S3 (Cloudflare R2 Presigned URLs), Resend REST API, `.ics` Calendar
- **Testing:** Jest (`42` test suites, `214` unit/integration tests)

```text
3mienres-backend/
├── api/index.js              # Vercel Serverless handler
├── app/
│   ├── config/               # Env config & Serverless DB cache
│   ├── controllers/          # HTTP request/response handlers
│   ├── errors/               # AppError factory
│   ├── integrations/         # R2, Payment Gateways, Resend Email, ICS
│   ├── jobs/                 # Background workers (No-show expiry, Outbox)
│   ├── middlewares/          # Auth (JWT + RBAC), Zod validate, Error handler
│   ├── models/               # Mongoose schemas & indexes
│   ├── realtime/             # Socket.io server & event emitters
│   ├── routes/               # Express routers
│   ├── services/             # Business logic & state machines
│   └── validators/           # Zod schemas
├── scripts/                  # Seed menu & upload assets lên R2
├── tests/                    # Jest unit & service tests
├── server.js                 # Local / persistent Node HTTP server
└── vercel.json               # Vercel rewrite config
```

---

## 🚀 Cài đặt & Khởi chạy

### 1. Cài đặt dependencies
```bash
npm install
```

### 2. Cấu hình biến môi trường
Copy file mẫu sang `.env` và điền các thông số cần thiết (`MONGO_URI`, `JWT_SECRET`, `R2_*`, `RESEND_API_KEY`, `OTP_SECRET`...):
```bash
cp .env.example .env
```

### 3. Nạp dữ liệu thực đơn mẫu (tùy chọn)
```bash
node scripts/seed-menu.js
```

### 4. Chạy server & kiểm thử
```bash
# Development (nodemon tự reload)
npm run dev

# Production
npm start

# Chạy toàn bộ Jest tests
npm test
```
Server mặc định chạy tại `http://localhost:3000`.

---

## 🔐 Tài khoản Demo (Local Seed)

> Các tài khoản dưới đây có sẵn trong database local (khi tạo user mới qua API hoặc seed, mật khẩu được băm bằng `bcryptjs`; kiểm tra/đặt lại mật khẩu trong DB local nếu cần):

| Vai trò | Email | Quyền hạn chính |
| :--- | :--- | :--- |
| **Manager** | `manager@gmail.com` | Quản lý bàn, thực đơn, voucher, duyệt hoàn tiền, báo cáo |
| **Staff (Thu ngân)** | `cashier@gmail.com` | Vận hành POS, check-in QR, thanh toán hóa đơn |
| **Staff (Phục vụ)** | `waiter@gmail.com` | Nhận bàn, gọi món tại bàn, theo dõi bếp (KDS) |
| **Customer (VIP)** | `khach.kimcuong@gmail.com` | Đặt bàn, đặt món mang đi, tích điểm hạng Kim Cương |
| **Customer (Vàng)** | `khach.vang@gmail.com` | Đặt bàn, sử dụng voucher, đánh giá món ăn |
