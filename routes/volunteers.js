const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const VolunteerController = require("../controllers/VolunteerController");

/**
 * @swagger
 * /v1/volunteers:
 *   get:
 *     summary: List all volunteer programs
 *     tags: [Volunteers]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [active, inactive, completed]
 *     responses:
 *       200:
 *         description: List of volunteer programs
 */
router.get("/", VolunteerController.listPrograms);

/**
 * @swagger
 * /v1/volunteers/my-applications:
 *   get:
 *     summary: Get current user's volunteer applications
 *     tags: [Volunteers]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of user's volunteer applications
 */
router.get("/my-applications", auth, VolunteerController.getMyApplications);

/**
 * @swagger
 * /v1/volunteers/applications:
 *   get:
 *     summary: List all volunteer applications (Admin)
 *     tags: [Volunteers]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *       - in: query
 *         name: programId
 *         schema:
 *           type: integer
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [pending, approved, rejected]
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: List of volunteer applications
 */
router.get("/applications", auth, VolunteerController.listApplications);

/**
 * @swagger
 * /v1/volunteers/applications/{applicationId}/status:
 *   put:
 *     summary: Update volunteer application status (Admin)
 *     tags: [Volunteers]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: applicationId
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - status
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [pending, approved, rejected]
 *               rejectionReason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Application status updated
 */
router.put(
  "/applications/:applicationId/status",
  auth,
  VolunteerController.updateApplicationStatus
);

/**
 * @swagger
 * /v1/volunteers/{id}:
 *   get:
 *     summary: Get volunteer program by ID
 *     tags: [Volunteers]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Volunteer program details
 *       404:
 *         description: Volunteer program not found
 */
router.get("/:id", VolunteerController.getProgramById);

/**
 * @swagger
 * /v1/volunteers:
 *   post:
 *     summary: Create a new volunteer program
 *     tags: [Volunteers]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - title
 *               - location
 *               - schedule
 *             properties:
 *               title:
 *                 type: string
 *               description:
 *                 type: string
 *               quota:
 *                 type: integer
 *               location:
 *                 type: string
 *               schedule:
 *                 type: string
 *               status:
 *                 type: string
 *                 enum: [active, inactive, completed]
 *     responses:
 *       201:
 *         description: Volunteer program created
 */
router.post("/", auth, VolunteerController.createProgram);

/**
 * @swagger
 * /v1/volunteers/{id}:
 *   put:
 *     summary: Update volunteer program
 *     tags: [Volunteers]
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
 *               title:
 *                 type: string
 *               description:
 *                 type: string
 *               quota:
 *                 type: integer
 *               location:
 *                 type: string
 *               schedule:
 *                 type: string
 *               status:
 *                 type: string
 *                 enum: [active, inactive, completed]
 *     responses:
 *       200:
 *         description: Volunteer program updated
 */
router.put("/:id", auth, VolunteerController.updateProgram);

/**
 * @swagger
 * /v1/volunteers/{id}:
 *   delete:
 *     summary: Delete volunteer program
 *     tags: [Volunteers]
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
 *         description: Volunteer program deleted
 */
router.delete("/:id", auth, VolunteerController.deleteProgram);

/**
 * @swagger
 * /v1/volunteers/{id}/apply:
 *   post:
 *     summary: Apply to a volunteer program
 *     tags: [Volunteers]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               notes:
 *                 type: string
 *     responses:
 *       201:
 *         description: Application submitted
 */
router.post("/:id/apply", auth, VolunteerController.applyProgram);

module.exports = router;
