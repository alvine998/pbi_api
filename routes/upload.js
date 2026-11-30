const express = require("express");
const router = express.Router();
const multer = require("multer");
const path = require("path");
const auth = require("../middleware/auth");
const { uploadParsedFiles } = require("../helpers/r2Storage");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif|webp|pdf|doc|docx|xls|xlsx|mp4|mp3/;
    const extname = allowedTypes.test(
      path.extname(file.originalname).toLowerCase()
    );
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname || mimetype) {
      return cb(null, true);
    }
    cb(new Error("File type not allowed"));
  },
});

const MediaController = require("../controllers/MediaController");

const getFileType = (mimetype) => {
  if (mimetype.startsWith("image/")) return "image";
  if (mimetype.startsWith("video/")) return "video";
  if (mimetype.startsWith("audio/")) return "audio";
  if (
    mimetype.includes("pdf") ||
    mimetype.includes("msword") ||
    mimetype.includes("officedocument")
  )
    return "document";
  return "other";
};

/**
 * @swagger
 * /v1/upload:
 *   post:
 *     summary: Upload a single file
 *     tags: [Upload]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: File uploaded successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 file:
 *                   type: object
 *                   properties:
 *                     filename:
 *                       type: string
 *                     originalname:
 *                       type: string
 *                     path:
 *                       type: string
 *                     size:
 *                       type: integer
 *                     url:
 *                       type: string
 */
router.post(
  "/",
  auth,
  upload.single("file"),
  uploadParsedFiles("uploads"),
  async (req, res) => {
  if (!req.file) {
    return res
      .status(400)
      .json({ error: "Bad Request", message: "No file uploaded" });
  }

  const fileUrl = req.file.url;

  // Save to Media library
  const media = await MediaController.saveMedia({
    filename: req.file.filename,
    originalname: req.file.originalname,
    mimetype: req.file.mimetype,
    size: req.file.size,
    url: fileUrl,
    type: getFileType(req.file.mimetype),
    userId: req.user ? req.user.id : null,
  });

  res.json({
    message: "File uploaded successfully",
    file: media || {
      filename: req.file.filename,
      originalname: req.file.originalname,
      path: req.file.url,
      size: req.file.size,
      url: fileUrl,
    },
  });
});

/**
 * @swagger
 * /v1/upload/multiple:
 *   post:
 *     summary: Upload multiple files
 *     tags: [Upload]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               files:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *     responses:
 *       200:
 *         description: Files uploaded successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 files:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       filename:
 *                         type: string
 *                       originalname:
 *                         type: string
 *                       url:
 *                         type: string
 */
router.post(
  "/multiple",
  auth,
  upload.array("files", 10),
  uploadParsedFiles("uploads"),
  async (req, res) => {
  if (!req.files || req.files.length === 0) {
    return res
      .status(400)
      .json({ error: "Bad Request", message: "No files uploaded" });
  }

  const savedFiles = [];

  for (const file of req.files) {
    const fileUrl = file.url;
    const media = await MediaController.saveMedia({
      filename: file.filename,
      originalname: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      url: fileUrl,
      type: getFileType(file.mimetype),
      userId: req.user ? req.user.id : null,
    });
    savedFiles.push(
      media || {
        filename: file.filename,
        originalname: file.originalname,
        size: file.size,
        url: fileUrl,
      }
    );
  }

  res.json({
    message: "Files uploaded successfully",
    files: savedFiles,
  });
});

module.exports = router;
