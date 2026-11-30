const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const admin = require("../middleware/admin");
const AppVersionController = require("../controllers/AppVersionController");

/**
 * @swagger
 * /v1/app-version/check:
 *   get:
 *     summary: Check app version for force or optional update
 *     tags: [App Version]
 *     parameters:
 *       - in: query
 *         name: platform
 *         schema:
 *           type: string
 *           enum: [android, ios, all]
 *           default: android
 *         description: Client platform
 *       - in: query
 *         name: version
 *         schema:
 *           type: string
 *           example: "1.4.0"
 *         description: Current installed app version
 *     responses:
 *       200:
 *         description: Version check result with updateType (force, optional, or none)
 *       400:
 *         description: Invalid platform or version format
 */
router.get("/check", AppVersionController.checkVersion);

/**
 * @swagger
 * /v1/app-version:
 *   get:
 *     summary: List all app version configurations
 *     tags: [App Version]
 *     responses:
 *       200:
 *         description: List of app version configurations
 */
router.get("/", AppVersionController.listAppVersions);

/**
 * @swagger
 * /v1/app-version:
 *   post:
 *     summary: Create app version configuration (Admin only)
 *     tags: [App Version]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - latestVersion
 *               - minSupportedVersion
 *             properties:
 *               platform:
 *                 type: string
 *                 enum: [android, ios, all]
 *                 default: all
 *               latestVersion:
 *                 type: string
 *                 example: "1.4.0"
 *               minSupportedVersion:
 *                 type: string
 *                 example: "1.0.0"
 *               forceUpdate:
 *                 type: boolean
 *                 default: false
 *               updateTitle:
 *                 type: string
 *               updateMessage:
 *                 type: string
 *               storeUrl:
 *                 type: string
 *               isActive:
 *                 type: boolean
 *                 default: true
 *     responses:
 *       201:
 *         description: App version config created
 *       400:
 *         description: Validation error
 */
router.post("/", auth, admin, AppVersionController.createAppVersion);

/**
 * @swagger
 * /v1/app-version/{id}:
 *   put:
 *     summary: Update app version configuration (Admin only)
 *     tags: [App Version]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               platform:
 *                 type: string
 *                 enum: [android, ios, all]
 *               latestVersion:
 *                 type: string
 *               minSupportedVersion:
 *                 type: string
 *               forceUpdate:
 *                 type: boolean
 *               updateTitle:
 *                 type: string
 *               updateMessage:
 *                 type: string
 *               storeUrl:
 *                 type: string
 *               isActive:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: App version config updated
 *       404:
 *         description: App version config not found
 */
router.put("/:id", auth, admin, AppVersionController.updateAppVersion);

/**
 * @swagger
 * /v1/app-version/{id}:
 *   delete:
 *     summary: Delete app version configuration (Admin only)
 *     tags: [App Version]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: App version config deleted
 *       404:
 *         description: App version config not found
 */
router.delete("/:id", auth, admin, AppVersionController.deleteAppVersion);

module.exports = router;
