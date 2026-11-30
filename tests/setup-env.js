// Biến môi trường tối thiểu để chạy test mà không cần file .env thật
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";
process.env.NODE_ENV = process.env.NODE_ENV || "test";
