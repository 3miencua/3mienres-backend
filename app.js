const path = require("path");
const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const helmet = require("helmet");
const config = require("./app/config/index");

const requestCase = require("./app/middlewares/request-case");
const { generalLimiter, authLimiter } = require("./app/middlewares/rate-limit");
const notFound = require("./app/middlewares/not-found");
const errorHandler = require("./app/errors/error-handler");
const { ok } = require("./app/utils/response");

const webhookRouter = require("./app/routes/webhook.routes");
const internalRouter = require("./app/routes/internal.routes");
const apiRouter = require("./app/routes/index");

const app = express();

// Đứng sau reverse proxy (Vercel/nginx) để rate limiter tính đúng IP
app.set("trust proxy", 1);

app.use(helmet());
app.use(cors({ origin: config.allowedOrigins, credentials: true }));
if (process.env.NODE_ENV !== "production") app.use(morgan("dev"));

// 1. Webhook & callback của cổng thanh toán: đứng TRƯỚC rate limiter và TRƯỚC bước đổi key snake→camel,
//    vì tham số (vnp_TxnRef…) phải giữ nguyên để kiểm chữ ký, và cổng cần nhận đúng định dạng phản hồi của nó.
app.use(webhookRouter);

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

// 2. Endpoint nội bộ cho cron (Vercel Cron gọi, xác thực bằng CRON_SECRET)
app.use("/internal", internalRouter);

// 3. API công khai: chống spam, rồi đổi key snake_case → camelCase cho code bên trong
app.use(generalLimiter);
app.use("/api/auth", authLimiter);
app.use("/api", requestCase, apiRouter);

// Ảnh upload cục bộ (khi chưa dùng R2)
app.use("/uploads", express.static(path.join(__dirname, "public/uploads")));

app.get("/", (req, res) =>
  ok(res, null, { message: "Chào mừng bạn đến với API Hệ thống Quản lý & Đặt bàn Nhà hàng 3 Miền Cua!" }),
);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
