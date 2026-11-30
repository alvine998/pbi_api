const News = require("../models/News");
const { Op } = require("sequelize");

exports.listNews = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "", status, category } = req.query;
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.max(1, parseInt(limit, 10) || 10);
    const offset = (parsedPage - 1) * parsedLimit;

    const where = {};
    if (search) {
      where[Op.or] = [
        { title: { [Op.like]: `%${search}%` } },
        { content: { [Op.like]: `%${search}%` } },
      ];
    }
    if (status) {
      where.status = status;
    }
    if (category) {
      where.category = category;
    }

    const { count, rows } = await News.findAndCountAll({
      where,
      limit: parsedLimit,
      offset,
      order: [
        ["createdAt", "DESC"],
        ["id", "DESC"],
      ],
    });

    const totalPages = Math.ceil(count / parsedLimit);

    res.json({
      totalItems: count,
      totalPages,
      currentPage: parsedPage,
      hasMore: parsedPage < totalPages,
      items: rows,
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.getNewsById = async (req, res) => {
  try {
    const { id } = req.params;
    const news = await News.findByPk(id);

    if (!news) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "News not found" });
    }

    res.json(news);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.createNews = async (req, res) => {
  try {
    const { title, category, content, status, image } = req.body;
    const news = await News.create({ title, category, content, status, image });
    res.status(201).json(news);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.updateNews = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, category, content, status, image } = req.body;

    const news = await News.findByPk(id);
    if (!news) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "News not found" });
    }

    await news.update({ title, category, content, status, image });
    res.json({ message: "News updated successfully", news });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.deleteNews = async (req, res) => {
  try {
    const { id } = req.params;
    const news = await News.findByPk(id);

    if (!news) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "News not found" });
    }

    await news.destroy();
    res.json({ message: "News deleted successfully" });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};
