const { randomUUID } = require("crypto");
const path = require("path");
const {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");

const getConfig = () => {
  const accountId = process.env.R2_ACCOUNT_ID;
  const bucket = process.env.R2_BUCKET_NAME;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const publicUrl = process.env.R2_PUBLIC_URL;
  const endpoint = process.env.R2_ENDPOINT ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : null);

  const missing = Object.entries({
    R2_BUCKET_NAME: bucket,
    R2_ACCESS_KEY_ID: accessKeyId,
    R2_SECRET_ACCESS_KEY: secretAccessKey,
    R2_PUBLIC_URL: publicUrl,
    R2_ENDPOINT: endpoint,
  })
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missing.length) {
    throw new Error(`Cloudflare R2 is not configured. Set: ${missing.join(", ")}`);
  }

  return { bucket, accessKeyId, secretAccessKey, publicUrl, endpoint };
};

let client;
const getClient = () => {
  if (!client) {
    const config = getConfig();
    client = new S3Client({
      region: "auto",
      endpoint: config.endpoint,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }
  return client;
};

const getPublicUrl = (key) => {
  const { publicUrl } = getConfig();
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  return `${publicUrl.replace(/\/+$/, "")}/${encodedKey}`;
};

const uploadFile = async (file, prefix = "uploads") => {
  const { bucket } = getConfig();
  const extension = path.extname(file.originalname || "").toLowerCase();
  const key = `${prefix}/${new Date().toISOString().slice(0, 10)}/${randomUUID()}${extension}`;

  await getClient().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype || "application/octet-stream",
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  file.key = key;
  file.filename = key;
  file.url = getPublicUrl(key);
  return file;
};

const uploadParsedFiles = (prefix) => async (req, res, next) => {
  try {
    if (req.file) await uploadFile(req.file, prefix);
    if (Array.isArray(req.files)) {
      for (const file of req.files) await uploadFile(file, prefix);
    } else if (req.files && typeof req.files === "object") {
      for (const files of Object.values(req.files)) {
        for (const file of files) await uploadFile(file, prefix);
      }
    }
    next();
  } catch (error) {
    next(error);
  }
};

const keyFromStoredValue = (value) => {
  if (!value || typeof value !== "string") return null;
  const publicUrl = process.env.R2_PUBLIC_URL?.replace(/\/+$/, "");
  if (publicUrl && value.startsWith(`${publicUrl}/`)) {
    return value.slice(publicUrl.length + 1).split("?")[0]
      .split("/").map(decodeURIComponent).join("/");
  }
  // Object keys have a directory prefix; old local filenames do not.
  if (!value.includes("/") || value.startsWith("http://") || value.startsWith("https://")) {
    return null;
  }
  return value.replace(/^\/+/, "");
};

const deleteObject = async (value) => {
  const key = keyFromStoredValue(value);
  if (!key) return false;
  const { bucket } = getConfig();
  await getClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  return true;
};

module.exports = { uploadFile, uploadParsedFiles, getPublicUrl, deleteObject };
