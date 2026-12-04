const mongoose = require("mongoose");
const config = require("./index");

const getCache = () => {
    if (!global.__mongooseCache) {
        global.__mongooseCache = { conn: null, promise: null };
    }
    return global.__mongooseCache;
};

/** Kết nối MongoDB cho môi trường Serverless, tái sử dụng connection giữa các lần gọi ấm. */
const connectServerlessDb = async ({ uri = config.mongoUri, connector = mongoose } = {}) => {
    const cache = getCache();
    if (cache.conn) return cache.conn;

    if (!cache.promise) {
        cache.promise = connector
            .connect(uri, { bufferCommands: false })
            .catch((err) => {
                // Reset promise nếu lỗi mạng để request tiếp theo có thể kết nối lại
                cache.promise = null;
                throw err;
            });
    }

    cache.conn = await cache.promise;
    return cache.conn;
};

const resetServerlessDbCache = () => {
    global.__mongooseCache = { conn: null, promise: null };
};

module.exports = { connectServerlessDb, resetServerlessDbCache };