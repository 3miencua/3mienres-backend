// // Lưu ảnh upload xuống đĩa (public/uploads/dishes). Sẽ thay bằng R2 (presigned upload) khi deploy Vercel:
// // FE đẩy thẳng lên R2 và chỉ gửi key về, nên middleware này chỉ dùng cho môi trường chạy trên máy/VPS.
// const path = require("path");
// const fs = require("fs");
// const multer = require("multer");
// const AppError = require("../../errors/app-error");
// const slugify = require("../../utils/slugify");

// const UPLOAD_DIR = path.join(__dirname, "../../../public/uploads/dishes");
// const PUBLIC_PREFIX = "/uploads/dishes";
// const ALLOWED_EXT = [".jpg", ".jpeg", ".png", ".webp", ".gif"];

// const storage = multer.diskStorage({
//   destination: (req, file, cb) => {
//     fs.mkdirSync(UPLOAD_DIR, { recursive: true });
//     cb(null, UPLOAD_DIR);
//   },
//   // Đặt tên file theo slug/tên món cho đẹp URL
//   filename: (req, file, cb) => {
//     const ext = path.extname(file.originalname).toLowerCase();
//     const rawName = req.query.slug || req.query.name || req.body?.slug || req.body?.name;
//     const base = rawName ? slugify(rawName) : "img";
//     cb(null, `${base}-${Date.now()}-${Math.round(Math.random() * 1e4)}${ext}`);
//   },
// });

// // Kiểm tra cả MIME lẫn phần mở rộng
// const fileFilter = (req, file, cb) => {
//   const ext = path.extname(file.originalname).toLowerCase();
//   if (file.mimetype.startsWith("image/") && ALLOWED_EXT.includes(ext)) return cb(null, true);
//   cb(AppError.of("UPLOAD_INVALID_FILE", "Chỉ chấp nhận file hình ảnh (jpg, jpeg, png, webp, gif)!"), false);
// };

// exports.singleImage = (field = "image") =>
//   multer({ storage, fileFilter, limits: { fileSize: 5 * 1024 * 1024 } }).single(field);

// exports.publicUrl = (filename) => `${PUBLIC_PREFIX}/${filename}`;
