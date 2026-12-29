const mysql = require('mysql2/promise');


const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  allowPublicKeyRetrieval: ["localhost", "127.0.0.1"].includes(process.env.DB_HOST),
  connectionLimit: 10,
});

module.exports = pool;