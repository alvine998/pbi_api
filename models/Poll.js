const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Poll = sequelize.define("Poll", {
  question: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  endDate: {
    type: DataTypes.DATE,
  },
});

const PollOption = sequelize.define("PollOption", {
  text: {
    type: DataTypes.STRING,
    allowNull: false,
  },
});

const PollVote = sequelize.define(
  "PollVote",
  {
    pollId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    optionId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
  },
  {
    indexes: [
      {
        unique: true,
        fields: ["pollId", "userId"],
      },
    ],
  }
);

Poll.hasMany(PollOption, { as: "options" });
PollOption.belongsTo(Poll);

Poll.hasMany(PollVote, { as: "votes", foreignKey: "pollId" });
PollVote.belongsTo(Poll, { foreignKey: "pollId" });

PollOption.hasMany(PollVote, { as: "votes", foreignKey: "optionId" });
PollVote.belongsTo(PollOption, { foreignKey: "optionId" });

module.exports = { Poll, PollOption, PollVote };
