const { z, requiredString } = require("../../core/validation/common");

const email = z
  .string({ required_error: "Vui lòng nhập email" })
  .trim()
  .toLowerCase()
  .email("Email không hợp lệ");

exports.register = z.object({
  name: requiredString("Họ tên"),
  email,
  password: z.string({ required_error: "Vui lòng nhập mật khẩu" }).min(6, "Mật khẩu phải có ít nhất 6 ký tự"),
  phone: requiredString("Số điện thoại"),
  // Chỉ được tự đăng ký vai trò khách hàng
  role: z.literal("customer", { errorMap: () => ({ message: "Bạn không có quyền tự đăng ký vai trò này" }) }).optional(),
});

exports.login = z.object({
  email,
  password: z.string({ required_error: "Vui lòng nhập mật khẩu" }).min(1, "Vui lòng nhập mật khẩu"),
});
