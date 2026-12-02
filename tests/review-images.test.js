const { createReview } = require("../app/validators/review.validator");

describe("review.validator - Kiểm tra ảnh đánh giá", () => {
    const base = { dishId: "65f0a1b2c3d4e5f6a7b8c9d0", rating: 5, comment: "Cua rất chắc thịt!" };

    test("chấp nhận đánh giá kèm tối đa 4 key ảnh R2", () => {
        const res = createReview.safeParse({
            ...base,
            images: ["reviews/1.webp", "reviews/2.webp"],
        });
        expect(res.success).toBe(true);
        expect(res.data.images).toHaveLength(2);
    });

    test("từ chối khi đính kèm quá 4 ảnh", () => {
        const res = createReview.safeParse({
            ...base,
            images: ["reviews/1.webp", "reviews/2.webp", "reviews/3.webp", "reviews/4.webp", "reviews/5.webp"],
        })
        expect(res.success).toBe(false);
    });

    test("mặc định images là mảng rỗng [] khi không gửi ảnh", () => {
        const res = createReview.safeParse(base)
        expect(res.success).toBe(true);
        expect(res.data.images).toEqual([]);
    });
});