const app = require("../app");
const { connectServerlessDb } = require("../app/config/db-serverless");

module.exports = async (req, res) => {
    await connectServerlessDb();
    return app(req, res);
};