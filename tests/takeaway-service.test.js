jest.mock("../app/models/dish.model", () => ({ findById: jest.fn() }));
const Dish = require("../app/models/dish.model");
const takeawayService = require("../app/services/takeaway.service");

describe("takeaway.service - Kiểm tra kênh bán của món", () => {
    test("từ chối khi khách đặt mang đi món chỉ phục vụ tại quán (DINE_IN)", async () => {
        Dish.findById.mockResolvedValue({
            _id: "d1",
            name: "Lẩu Mắm Miền Tây",
            price: 280000,
            status: "AVAILABLE",
            availability: true,
            channels: ["DINE_IN"],
        });

        await expect(
            takeawayService.create(null, {
                customerName: "Nguyễn Văn A",
                phone: "0909123456",
                fulfillment: "PICKUP",
                payMethod: "COD",
                items: [{ dish: "d1", qty: 1 }],
            }),
        ).rejects.toMatchObject({ statusCode: 400 });
    });
});