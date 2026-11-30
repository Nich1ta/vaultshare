const rateLimit = require("express-rate-limit");

const common = {
  standardHeaders: "draft-7", 
  legacyHeaders: false,
  message: { error: "Too many attempts, try again later" },
};


const loginLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LOGIN_RATE_LIMIT) || 10,
  skipSuccessfulRequests: true, 
});


const registerLimiter = rateLimit({
  ...common,
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.REGISTER_RATE_LIMIT) || 5,
});


const apiLimiter = rateLimit({
  ...common,
  windowMs: 60 * 1000,
  limit: Number(process.env.API_RATE_LIMIT) || 300,
  message: { error: "Too many requests, slow down" },
});

module.exports = { loginLimiter, registerLimiter, apiLimiter };