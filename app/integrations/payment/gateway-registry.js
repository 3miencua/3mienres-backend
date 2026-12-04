const AppError = require("../../errors/app-error");

// Registry lưu danh sách các cổng thanh toán: VIETQR, MOMO, PAYPAL, STRIPE...
const gateways = new Map();

const registerGateway = (provider, adapter) => {
    gateways.set(String(provider).toUpperCase(), adapter);
};

const getGateway = (provider) => {
    const key = String(provider || "").toUpperCase();
    const adapter = gateways.get(key);
    if (!adapter) {
        throw AppError.of("VALIDATION_ERROR", `Cổng thanh toán '${key}' chưa được hỗ trợ`);
    }
    return adapter;
};

module.exports = { registerGateway, getGateway };