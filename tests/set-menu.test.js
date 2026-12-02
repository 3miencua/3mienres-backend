
const { createSetMenu, updateSetMenu } = require("../app/validators/set-menu.validator");

describe("set-menu.validator - Kiểm tra dữ liệu Mâm cơm", () => {
    const validSetMenu = {
        name: "Mâm Cơm Gia Đình Miền Bắc",
        region: "Bắc",
        serves: 4,
        price: 450000,
        items: [
            { dish: "65f0a1b2c3d4e5f6a7b8c9d1", quantity: 1 },
            { dish: "65f0a1b2c3d4e5f6a7b8c9d2", quantity: 2 },
        ],
    };

    test("chấp nhận mâm cơm hợp lệ có đủ từ 2 món trở lên", () => {
        const res = createSetMenu.safeParse(validSetMenu);
        expect(res.success).toBe(true);
    });

    test("từ chối khi mâm cơm chỉ có 1 món", () => {
        const res = createSetMenu.safeParse({
            ...validSetMenu,
            items: [
                { dish: "65f0a1b2c3d4e5f6a7b8c9d1", quantity: 1 },
            ],
        });

        expect(res.success).toBe(false);
    });

    test("từ chối khi giá mâm cơm là số âm", () => {
        const res = createSetMenu.safeParse({
            ...validSetMenu,
            price: -100000,
        });

        expect(res.success).toBe(false);
    });

    test("updateSetMenu cho phép chỉ cập nhật mỗi giá (nhờ .partial())", () => {
        const res = updateSetMenu.safeParse({
            price: 420000,
        });

        expect(res.success).toBe(true);
    });
});
