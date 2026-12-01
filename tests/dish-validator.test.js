const { createDish, updateDish } = require("../app/validators/dish.validator");

describe("dish.validator - Kiểm tra status và channels (PLAN §9)", () => {
    const validDish = {
        name: "Cua rang me Cà Mau",
        category: "65f0a1b2c3d4e5f6a7b8c9d0", // 24 ký tự hex chuẩn ObjectId
        price: 350000,
        region: "Nam",
    };

    test("chấp nhận món hợp lệ có status SOLD_OUT và chỉ bán tại quán (DINE_IN)", () => {
        const res = createDish.safeParse({
            ...validDish,
            status: "SOLD_OUT",
            channels: ["DINE_IN"],
        });
        expect(res.success).toBe(true);
    });

    test("từ chối khi status không nằm trong AVAILABLE | SOLD_OUT | HIDDEN", () => {
        const res = createDish.safeParse({ ...validDish, status: "DELETE" });
        expect(res.success).toBe(false);
    });

    test("từ chối khi channels là mảng rỗng []", () => {
        const res = createDish.safeParse({ ...validDish, channels: [] });
        expect(res.success).toBe(false);
    });

    test("updateDish cho phép chỉ cập nhật mỗi status sang HIDDEN", () => {
        const res = updateDish.safeParse({ status: "HIDDEN" });
        expect(res.success).toBe(true);
    });
});