const fs = require("fs");
const path = require("path");
const { DISHES, CATEGORIES } = require("../scripts/seed-menu");

const ASSETS_ROOT = path.resolve(__dirname, "../../docs/redesign/assets");

describe("seed-menu - Kiểm tra tính toàn vẹn dữ liệu 3 miền", () => {
    test("không có slug món ăn nào bị trùng lặp", () => {
        const slugs = DISHES.map((d) => d.slug);
        expect(new Set(slugs).size).toBe(slugs.length);
    });

    test("mọi món đều trỏ tới categorySlug hợp lệ", () => {
        const validCatSlugs = new Set(CATEGORIES.map((c) => c.slug));
        for (const dish of DISHES) {
            expect(validCatSlugs.has(dish.categorySlug)).toBe(true);
        }
    });

    test("key ảnh R2 của mọi món đều khớp thư mục thật trong docs/redesign/assets", () => {
        for (const dish of DISHES) {
            const folderPath = path.join(ASSETS_ROOT, dish.image);
            expect(fs.existsSync(folderPath)).toBe(true);
        }
    });
});