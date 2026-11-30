const jwt = require("jsonwebtoken");
const sequelize = require("../config/database");
const { Poll, PollOption, PollVote } = require("../models/Poll");

const getOptionalUserId = (req) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return null;

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET || "your_jwt_secret_key_here"
    );
    return decoded?.id ?? null;
  } catch {
    return null;
  }
};

const formatPollsWithVotes = async (polls, userId = null) => {
  if (!polls.length) return [];

  const pollIds = polls.map((p) => p.id);

  const voteCounts = await PollVote.findAll({
    where: { pollId: pollIds },
    attributes: [
      "pollId",
      "optionId",
      [sequelize.fn("COUNT", sequelize.col("id")), "count"],
    ],
    group: ["pollId", "optionId"],
    raw: true,
  });

  const countMap = new Map();
  for (const row of voteCounts) {
    countMap.set(`${row.pollId}:${row.optionId}`, Number(row.count) || 0);
  }

  const userVoteMap = new Map();
  if (userId != null) {
    const userVotes = await PollVote.findAll({
      where: { pollId: pollIds, userId },
      attributes: ["pollId", "optionId"],
      raw: true,
    });
    for (const vote of userVotes) {
      userVoteMap.set(vote.pollId, vote.optionId);
    }
  }

  return polls.map((poll) => {
    const plain = typeof poll.toJSON === "function" ? poll.toJSON() : poll;
    let totalVotes = 0;
    const options = (plain.options || []).map((opt) => {
      const votes = countMap.get(`${plain.id}:${opt.id}`) || 0;
      totalVotes += votes;
      return {
        ...opt,
        votes,
      };
    });

    return {
      ...plain,
      totalVotes,
      selectedOptionId: userVoteMap.get(plain.id) ?? null,
      options,
    };
  });
};

exports.listPolls = async (req, res) => {
  try {
    const { page = 1, limit = 10 } = req.query;
    const parsedLimit = parseInt(limit, 10) || 10;
    const parsedPage = parseInt(page, 10) || 1;
    const offset = (parsedPage - 1) * parsedLimit;
    const userId = getOptionalUserId(req);

    const { count, rows } = await Poll.findAndCountAll({
      include: [{ model: PollOption, as: "options" }],
      distinct: true,
      limit: parsedLimit,
      offset,
      order: [["createdAt", "DESC"]],
    });

    const items = await formatPollsWithVotes(rows, userId);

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

exports.getPollById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = getOptionalUserId(req);
    const poll = await Poll.findByPk(id, {
      include: [{ model: PollOption, as: "options" }],
    });

    if (!poll) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Poll not found" });
    }

    const [formattedPoll] = await formatPollsWithVotes([poll], userId);
    res.json(formattedPoll);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.votePoll = async (req, res) => {
  try {
    const { id } = req.params;
    const { optionId } = req.body;
    const userId = req.user?.id;

    if (optionId === undefined || optionId === null || optionId === "") {
      return res
        .status(400)
        .json({ error: "Bad Request", message: "optionId is required" });
    }

    const poll = await Poll.findByPk(id);
    if (!poll) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Poll not found" });
    }

    if (poll.endDate && new Date(poll.endDate).getTime() < Date.now()) {
      return res
        .status(400)
        .json({ error: "Bad Request", message: "Poll has ended" });
    }

    const option = await PollOption.findOne({
      where: { id: optionId, PollId: poll.id },
    });
    if (!option) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Poll option not found" });
    }

    const existingVote = await PollVote.findOne({
      where: { pollId: poll.id, userId },
    });

    if (existingVote) {
      if (existingVote.optionId !== option.id) {
        await existingVote.update({ optionId: option.id });
      }
    } else {
      await PollVote.create({
        pollId: poll.id,
        optionId: option.id,
        userId,
      });
    }

    const pollWithOpts = await Poll.findByPk(poll.id, {
      include: [{ model: PollOption, as: "options" }],
    });
    const [formattedPoll] = await formatPollsWithVotes([pollWithOpts], userId);

    res.json({
      message: "Vote recorded successfully",
      poll: formattedPoll,
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.createPoll = async (req, res) => {
  try {
    const { question, options, endDate } = req.body;
    const poll = await Poll.create({ question, endDate });

    if (options && Array.isArray(options)) {
      await Promise.all(
        options.map((opt) =>
          PollOption.create({
            text: typeof opt === "string" ? opt : opt.text,
            PollId: poll.id,
          })
        )
      );
    }

    const pollWithOpts = await Poll.findByPk(poll.id, { include: ["options"] });
    res.status(201).json(pollWithOpts);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.updatePoll = async (req, res) => {
  try {
    const { id } = req.params;
    const { question, endDate, options } = req.body;

    const poll = await Poll.findByPk(id);
    if (!poll) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Poll not found" });
    }

    await poll.update({ question, endDate });

    // Update options if provided
    if (options && Array.isArray(options)) {
      // Delete existing votes and options
      await PollVote.destroy({ where: { pollId: id } });
      await PollOption.destroy({ where: { PollId: id } });
      // Create new options
      await Promise.all(
        options.map((opt) =>
          PollOption.create({
            text: typeof opt === "string" ? opt : opt.text,
            PollId: id,
          })
        )
      );
    }

    const updatedPoll = await Poll.findByPk(id, { include: ["options"] });
    const [formattedPoll] = await formatPollsWithVotes(
      [updatedPoll],
      req.user?.id ?? null
    );
    res.json({ message: "Poll updated successfully", poll: formattedPoll });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.deletePoll = async (req, res) => {
  try {
    const { id } = req.params;
    const poll = await Poll.findByPk(id);

    if (!poll) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Poll not found" });
    }

    // Delete associated votes and options first
    await PollVote.destroy({ where: { pollId: id } });
    await PollOption.destroy({ where: { PollId: id } });
    await poll.destroy();
    res.json({ message: "Poll deleted successfully" });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};
