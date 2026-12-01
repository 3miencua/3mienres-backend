const mongoose = require("mongoose");
const config = require("../app/config");
const Category = require("../app/models/category.model");
const Dish = require("../app/models/dish.model");

const CATEGORIES = [
    { name: "Món chính", slug: "mon-chinh", description: "Đặc sản ăn no 3 miền" },
    { name: "Lẩu & Nướng", slug: "lau-nuong", description: "Lẩu và nướng thưởng thức tại quán" },
    { name: "Ăn vặt & Bánh", slug: "an-vat-banh", description: "Bánh truyền thống quê hương" },
    { name: "Đồ uống & Chè", slug: "do-uong-che", description: "Trà, cà phê và chè giải nhiệt" },
];

// image lưu key R2 khớp đúng thư mục docs/redesign/assets/dishes/{mien}/{slug}
const DISHES = [
    // Miền Bắc
    { name: "Phở Bò Hà Nội", slug: "pho-bo", region: "Bắc", categorySlug: "mon-chinh", price: 65000, image: "dishes/bac/pho-bo", channels: ["DINE_IN", "TAKEAWAY"] },
    { name: "Bún Chả Hà Nội", slug: "bun-cha", region: "Bắc", categorySlug: "mon-chinh", price: 60000, image: "dishes/bac/bun-cha", channels: ["DINE_IN", "TAKEAWAY"] },
    { name: "Chả Cá Lã Vọng", slug: "cha-ca", region: "Bắc", categorySlug: "lau-nuong", price: 145000, image: "dishes/bac/cha-ca", channels: ["DINE_IN"] },
    // Miền Trung
    { name: "Bún Bò Huế", slug: "bun-bo-hue", region: "Trung", categorySlug: "mon-chinh", price: 65000, image: "dishes/trung/bun-bo-hue", channels: ["DINE_IN", "TAKEAWAY"] },
    { name: "Mì Quảng Tôm Thịt", slug: "mi-quang", region: "Trung", categorySlug: "mon-chinh", price: 60000, image: "dishes/trung/mi-quang", channels: ["DINE_IN", "TAKEAWAY"] },
    { name: "Bánh Canh Cua Huế", slug: "banh-canh-cua", region: "Trung", categorySlug: "mon-chinh", price: 75000, image: "dishes/trung/banh-canh-cua", channels: ["DINE_IN", "TAKEAWAY"] },
    // Miền Nam
    { name: "Cơm Tấm Sườn Bì Chả", slug: "com-tam", region: "Nam", categorySlug: "mon-chinh", price: 65000, image: "dishes/nam/com-tam", channels: ["DINE_IN", "TAKEAWAY"] },
    { name: "Bánh Xèo Miền Tây", slug: "banh-xeo", region: "Nam", categorySlug: "an-vat-banh", price: 70000, image: "dishes/nam/banh-xeo", channels: ["DINE_IN", "TAKEAWAY"] },
    { name: "Lẩu Mắm Miền Tây", slug: "lau-mam", region: "Nam", categorySlug: "lau-nuong", price: 280000, image: "dishes/nam/lau-mam", channels: ["DINE_IN"] },
];

async function seedMenu() {
    await mongoose.connect(config.mongoUri);
    try {
        // 1. Upsert danh mục và lưu map slug -> _id
        const categoryMap = {};
        for (const cat of CATEGORIES) {
            const doc = await Category.findOneAndUpdate(
                { slug: cat.slug },
                { $set: cat },
                { upsert: true, new: true },
            );
            categoryMap[cat.slug] = doc._id;
        }

        for (const item of DISHES) {
            await Dish.findOneAndUpdate(
                { $or: [{ slug: item.slug }, { name: item.name }] }, {
                $set: {
                    name: item.name,
                    slug: item.slug,
                    region: item.region,
                    category: categoryMap[item.categorySlug],
                    price: item.price,
                    image: item.image,
                    channels: item.channels,
                    description: `Dac san ${item.name} chuan vi mien ${item.region}`,
                    status: "AVAILABLE",
                    availability: true,
                },
            },
                { upsert: true, new: true }
            );
        }

        console.log(`✅ Đã seed thành công ${CATEGORIES.length} danh mục và ${DISHES.length} món 3 miền!`);
    } finally {
        await mongoose.disconnect();
    }
}

// Chỉ tự chạy khi gọi trực tiếp `node scripts/seed-menu.js` (không chạy khi file được require vào Jest test!)
if (require.main === module) {
    seedMenu().catch((err) => {
        console.error("❌ Lỗi seed:", err);
        process.exit(1);
    });
}

module.exports = { CATEGORIES, DISHES, seedMenu };