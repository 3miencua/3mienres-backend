const AppError = require("../errors/app-error");

module.exports = (req, res, next) => next(AppError.of("ROUTE_NOT_FOUND"));
