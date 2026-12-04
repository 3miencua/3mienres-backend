const { connectServerlessDb, resetServerlessDbCache } = require("../app/config/db-serverless");

describe("Module 15 - Serverless MongoDB Connection Cache", () => {
    beforeEach(() => {
        resetServerlessDbCache();
    });

    test("tái sử dụng 1 promise kết nối duy nhất khi nhiều request gọi đồng thời", async () => {
        const fakeConn = { readyState: 1 };
        const fakeConnector = { connect: jest.fn().mockResolvedValue(fakeConn) };

        const [c1, c2, c3] = await Promise.all([
            connectServerlessDb({ uri: "mongodb://fake", connector: fakeConnector }),
            connectServerlessDb({ uri: "mongodb://fake", connector: fakeConnector }),
            connectServerlessDb({ uri: "mongodb://fake", connector: fakeConnector }),
        ]);

        expect(c1).toBe(fakeConn);
        expect(c2).toBe(fakeConn);
        expect(c3).toBe(fakeConn);
        expect(fakeConnector.connect).toHaveBeenCalledTimes(1);
    });

    test("reset cache khi connect thất bại để lần gọi sau thử kết nối lại được", async () => {
        const fakeConn = { readyState: 1 };
        const fakeConnector = {
            connect: jest.fn()
                .mockRejectedValueOnce(new Error("Atlas timeout"))
                .mockResolvedValueOnce(fakeConn),
        };

        await expect(
            connectServerlessDb({ uri: "mongodb://fake", connector: fakeConnector }),
        ).rejects.toThrow("Atlas timeout");

        const recovered = await connectServerlessDb({ uri: "mongodb://fake", connector: fakeConnector });
        expect(recovered).toBe(fakeConn);
        expect(fakeConnector.connect).toHaveBeenCalledTimes(2);
    });
});