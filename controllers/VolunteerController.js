const jwt = require("jsonwebtoken");
const { Op, fn, col } = require("sequelize");
const VolunteerProgram = require("../models/VolunteerProgram");
const VolunteerApplication = require("../models/VolunteerApplication");
const User = require("../models/User");
const { logActivity } = require("../helpers/activityLogger");

function getOptionalUserId(req) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return null;
  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET || "your_jwt_secret_key_here"
    );
    return decoded?.id || null;
  } catch {
    return null;
  }
}

exports.listPrograms = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "", status } = req.query;
    const parsedPage = Math.max(1, parseInt(page) || 1);
    const parsedLimit = Math.max(1, parseInt(limit) || 10);
    const offset = (parsedPage - 1) * parsedLimit;

    const where = {};
    if (search) {
      where[Op.or] = [
        { title: { [Op.like]: `%${search}%` } },
        { location: { [Op.like]: `%${search}%` } },
        { description: { [Op.like]: `%${search}%` } },
      ];
    }
    if (status) {
      where.status = status;
    }

    const { count, rows } = await VolunteerProgram.findAndCountAll({
      where,
      limit: parsedLimit,
      offset,
      order: [["createdAt", "DESC"]],
    });

    const programIds = rows.map((p) => p.id);
    const countsMap = {};
    const myStatusMap = {};

    if (programIds.length > 0) {
      const appCounts = await VolunteerApplication.findAll({
        where: { programId: { [Op.in]: programIds } },
        attributes: [
          "programId",
          "status",
          [fn("COUNT", col("id")), "total"],
        ],
        group: ["programId", "status"],
        raw: true,
      });

      for (const row of appCounts) {
        if (!countsMap[row.programId]) {
          countsMap[row.programId] = { total: 0, approved: 0, pending: 0 };
        }
        const total = parseInt(row.total, 10) || 0;
        countsMap[row.programId].total += total;
        if (row.status === "approved") {
          countsMap[row.programId].approved += total;
        } else if (row.status === "pending") {
          countsMap[row.programId].pending += total;
        }
      }

      const currentUserId = getOptionalUserId(req);
      if (currentUserId) {
        const myApps = await VolunteerApplication.findAll({
          where: {
            programId: { [Op.in]: programIds },
            userId: currentUserId,
          },
          attributes: ["programId", "status"],
          raw: true,
        });
        for (const app of myApps) {
          myStatusMap[app.programId] = app.status;
        }
      }
    }

    const items = rows.map((program) => {
      const plain = program.toJSON();
      const counts = countsMap[program.id] || {
        total: 0,
        approved: 0,
        pending: 0,
      };
      return {
        ...plain,
        applicantsCount: counts.total,
        approvedCount: counts.approved,
        pendingCount: counts.pending,
        myApplicationStatus: myStatusMap[program.id] || null,
      };
    });

    res.json({
      totalItems: count,
      totalPages: Math.ceil(count / parsedLimit),
      currentPage: parsedPage,
      items,
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.getProgramById = async (req, res) => {
  try {
    const { id } = req.params;
    const program = await VolunteerProgram.findByPk(id);

    if (!program) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Volunteer program not found" });
    }

    const [applicantsCount, approvedCount] = await Promise.all([
      VolunteerApplication.count({ where: { programId: id } }),
      VolunteerApplication.count({
        where: { programId: id, status: "approved" },
      }),
    ]);

    let myApplicationStatus = null;
    const currentUserId = getOptionalUserId(req);
    if (currentUserId) {
      const myApp = await VolunteerApplication.findOne({
        where: { programId: id, userId: currentUserId },
        attributes: ["status"],
      });
      myApplicationStatus = myApp ? myApp.status : null;
    }

    res.json({
      ...program.toJSON(),
      applicantsCount,
      approvedCount,
      myApplicationStatus,
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.createProgram = async (req, res) => {
  try {
    const { title, description, quota, location, schedule, status } = req.body;

    if (!title || !location || !schedule) {
      return res.status(400).json({
        error: "Bad Request",
        message: "Title, location, and schedule are required",
      });
    }

    const parsedQuota = quota !== undefined ? parseInt(quota, 10) : 0;
    if (Number.isNaN(parsedQuota) || parsedQuota < 0) {
      return res.status(400).json({
        error: "Bad Request",
        message: "Quota must be a non-negative integer",
      });
    }

    const createdBy = req.user ? req.user.id : null;
    const program = await VolunteerProgram.create({
      title: String(title).trim(),
      description: description || "",
      quota: parsedQuota,
      location: String(location).trim(),
      schedule: String(schedule).trim(),
      status: status || "active",
      createdBy,
    });

    await logActivity(
      req,
      "create",
      "VolunteerProgram",
      program.id,
      `Created volunteer program: ${program.title}`
    );

    res.status(201).json(program);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.updateProgram = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, quota, location, schedule, status } = req.body;

    const program = await VolunteerProgram.findByPk(id);
    if (!program) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Volunteer program not found" });
    }

    const updates = {};
    if (title !== undefined) updates.title = String(title).trim();
    if (description !== undefined) updates.description = description;
    if (quota !== undefined) {
      const parsedQuota = parseInt(quota, 10);
      if (Number.isNaN(parsedQuota) || parsedQuota < 0) {
        return res.status(400).json({
          error: "Bad Request",
          message: "Quota must be a non-negative integer",
        });
      }
      updates.quota = parsedQuota;
    }
    if (location !== undefined) updates.location = String(location).trim();
    if (schedule !== undefined) updates.schedule = String(schedule).trim();
    if (status !== undefined) updates.status = status;

    await program.update(updates);

    await logActivity(
      req,
      "update",
      "VolunteerProgram",
      program.id,
      `Updated volunteer program: ${program.title}`
    );

    res.json({ message: "Volunteer program updated successfully", program });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.deleteProgram = async (req, res) => {
  try {
    const { id } = req.params;
    const program = await VolunteerProgram.findByPk(id);

    if (!program) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Volunteer program not found" });
    }

    const title = program.title;
    await program.destroy();

    await logActivity(
      req,
      "delete",
      "VolunteerProgram",
      id,
      `Deleted volunteer program: ${title}`
    );

    res.json({ message: "Volunteer program deleted successfully" });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.applyProgram = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const { notes } = req.body || {};

    const program = await VolunteerProgram.findByPk(id);
    if (!program) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Volunteer program not found" });
    }

    if (program.status !== "active") {
      return res.status(400).json({
        error: "Bad Request",
        message: "Program volunteer sedang tidak aktif",
      });
    }

    const existing = await VolunteerApplication.findOne({
      where: { programId: id, userId },
    });
    if (existing) {
      return res.status(400).json({
        error: "Bad Request",
        message: "Anda sudah mengajukan diri pada program volunteer ini",
      });
    }

    if (program.quota > 0) {
      const approvedCount = await VolunteerApplication.count({
        where: { programId: id, status: "approved" },
      });
      if (approvedCount >= program.quota) {
        return res.status(400).json({
          error: "Bad Request",
          message: "Kuota relawan untuk program ini sudah terpenuhi",
        });
      }
    }

    const application = await VolunteerApplication.create({
      programId: program.id,
      userId,
      notes: notes || null,
      status: "pending",
    });

    await logActivity(
      req,
      "create",
      "VolunteerApplication",
      application.id,
      `Applied to volunteer program: ${program.title}`
    );

    res.status(201).json({
      message: "Permohonan relawan berhasil dikirim",
      application,
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.getMyApplications = async (req, res) => {
  try {
    const userId = req.user.id;
    const applications = await VolunteerApplication.findAll({
      where: { userId },
      include: [
        {
          model: VolunteerProgram,
          as: "program",
        },
      ],
      order: [["createdAt", "DESC"]],
    });

    res.json({ items: applications });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.listApplications = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      programId,
      status,
      search = "",
    } = req.query;
    const parsedPage = Math.max(1, parseInt(page) || 1);
    const parsedLimit = Math.max(1, parseInt(limit) || 10);
    const offset = (parsedPage - 1) * parsedLimit;

    const where = {};
    if (programId) where.programId = programId;
    if (status) where.status = status;

    const userWhere = search
      ? {
          [Op.or]: [
            { name: { [Op.like]: `%${search}%` } },
            { email: { [Op.like]: `%${search}%` } },
          ],
        }
      : undefined;

    const { count, rows } = await VolunteerApplication.findAndCountAll({
      where,
      include: [
        {
          model: VolunteerProgram,
          as: "program",
          attributes: ["id", "title", "location", "schedule", "quota", "status"],
        },
        {
          model: User,
          as: "user",
          attributes: ["id", "name", "email", "phone", "avatar"],
          ...(userWhere ? { where: userWhere, required: true } : {}),
        },
      ],
      limit: parsedLimit,
      offset,
      order: [["createdAt", "DESC"]],
    });

    res.json({
      totalItems: count,
      totalPages: Math.ceil(count / parsedLimit),
      currentPage: parsedPage,
      items: rows,
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.updateApplicationStatus = async (req, res) => {
  try {
    const { applicationId } = req.params;
    const { status, rejectionReason } = req.body;

    if (!["pending", "approved", "rejected"].includes(status)) {
      return res.status(400).json({
        error: "Bad Request",
        message: "Status must be pending, approved, or rejected",
      });
    }

    const application = await VolunteerApplication.findByPk(applicationId, {
      include: [{ model: VolunteerProgram, as: "program" }],
    });

    if (!application) {
      return res.status(404).json({
        error: "Not Found",
        message: "Volunteer application not found",
      });
    }

    if (
      status === "approved" &&
      application.status !== "approved" &&
      application.program &&
      application.program.quota > 0
    ) {
      const approvedCount = await VolunteerApplication.count({
        where: { programId: application.programId, status: "approved" },
      });
      if (approvedCount >= application.program.quota) {
        return res.status(400).json({
          error: "Bad Request",
          message: "Kuota relawan untuk program ini sudah penuh",
        });
      }
    }

    await application.update({
      status,
      rejectionReason: status === "rejected" ? rejectionReason || null : null,
      reviewedBy: req.user ? req.user.id : null,
      reviewedAt: new Date(),
    });

    await logActivity(
      req,
      "update",
      "VolunteerApplication",
      application.id,
      `Updated volunteer application #${application.id} status to ${status}`
    );

    res.json({
      message: "Application status updated successfully",
      application,
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};
