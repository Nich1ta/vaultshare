const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function blobPath(id) {
  return path.join(UPLOAD_DIR, id);
}

async function removeBlob(id) {
  await fs.promises.unlink(blobPath(id)).catch((err) => console.error(err));
}

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    fs.createReadStream(filePath)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });
}

module.exports = { UPLOAD_DIR, blobPath, removeBlob, hashFile };