const AppVersion = require("../models/AppVersion");
const { logActivity } = require("../helpers/activityLogger");

const SEMVER_REGEX = /^\d+(\.\d+){0,2}$/;

/**
 * Compare two semantic version strings (e.g. "1.4.0" vs "1.3.2").
 * Returns -1 if a < b, 0 if a == b, 1 if a > b.
 */
function compareVersions(a, b) {
  const clean = (v) =>
    String(v || "0")
      .trim()
      .split(/[-+]/)[0]
      .split(".")
      .map((n) => parseInt(n, 10) || 0);

  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length, 3);

  for (let i = 0; i < len; i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na < nb) return -1;
    if (na > nb) return 1;
  }
  return 0;
}

function isValidVersion(v) {
  return typeof v === "string" && SEMVER_REGEX.test(v.trim());
}

exports.checkVersion = async (req, res) => {
  try {
    const platform = String(req.query.platform || "android").toLowerCase();
    const currentVersion = req.query.version ? String(req.query.version).trim() : null;

    if (!["android", "ios", "all"].includes(platform)) {
      return res.status(400).json({
        error: "Bad Request",
        message: "Invalid platform. Allowed values: android, ios, all",
      });
    }

    if (currentVersion && !isValidVersion(currentVersion)) {
      return res.status(400).json({
        error: "Bad Request",
        message: "Invalid version format. Expected semantic version (e.g., 1.4.0)",
      });
    }

    let config = await AppVersion.findOne({
      where: { platform, isActive: true },
    });

    if (!config && platform !== "all") {
      config = await AppVersion.findOne({
        where: { platform: "all", isActive: true },
      });
    }

    if (!config) {
      return res.json({
        platform,
        currentVersion,
        latestVersion: currentVersion,
        minSupportedVersion: null,
        updateRequired: false,
        forceUpdate: false,
        optionalUpdate: false,
        updateType: "none",
        title: null,
        message: null,
        storeUrl: null,
      });
    }

    let forceUpdate = false;
    let optionalUpdate = false;
    let updateType = "none";

    if (currentVersion) {
      const isBelowMin = compareVersions(currentVersion, config.minSupportedVersion) < 0;
      const isBelowLatest = compareVersions(currentVersion, config.latestVersion) < 0;

      forceUpdate = isBelowMin || (Boolean(config.forceUpdate) && isBelowLatest);
      optionalUpdate = !forceUpdate && isBelowLatest;
      updateType = forceUpdate ? "force" : optionalUpdate ? "optional" : "none";
    }

    return res.json({
      platform: config.platform,
      currentVersion,
      latestVersion: config.latestVersion,
      minSupportedVersion: config.minSupportedVersion,
      updateRequired: forceUpdate || optionalUpdate,
      forceUpdate,
      optionalUpdate,
      updateType,
      title: config.updateTitle,
      message: config.updateMessage,
      storeUrl: config.storeUrl,
    });
  } catch (error) {
    return res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.listAppVersions = async (req, res) => {
  try {
    const versions = await AppVersion.findAll({
      order: [["platform", "ASC"]],
    });
    return res.json(versions);
  } catch (error) {
    return res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.createAppVersion = async (req, res) => {
  try {
    const {
      platform = "all",
      latestVersion,
      minSupportedVersion,
      forceUpdate = false,
      updateTitle,
      updateMessage,
      storeUrl,
      isActive = true,
    } = req.body;

    if (!isValidVersion(latestVersion) || !isValidVersion(minSupportedVersion)) {
      return res.status(400).json({
        error: "Bad Request",
        message: "latestVersion and minSupportedVersion must be valid version strings (e.g., 1.4.0)",
      });
    }

    if (compareVersions(minSupportedVersion, latestVersion) > 0) {
      return res.status(400).json({
        error: "Bad Request",
        message: "minSupportedVersion cannot be greater than latestVersion",
      });
    }

    const existing = await AppVersion.findOne({ where: { platform } });
    if (existing) {
      return res.status(400).json({
        error: "Bad Request",
        message: `App version config for platform '${platform}' already exists`,
      });
    }

    const appVersion = await AppVersion.create({
      platform,
      latestVersion: latestVersion.trim(),
      minSupportedVersion: minSupportedVersion.trim(),
      forceUpdate,
      updateTitle,
      updateMessage,
      storeUrl,
      isActive,
    });

    await logActivity(
      req,
      "create",
      "AppVersion",
      appVersion.id,
      `Created app version config for ${platform}: latest ${latestVersion}, min ${minSupportedVersion}`
    );

    return res.status(201).json(appVersion);
  } catch (error) {
    return res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.updateAppVersion = async (req, res) => {
  try {
    const { id } = req.params;
    const appVersion = await AppVersion.findByPk(id);

    if (!appVersion) {
      return res.status(404).json({
        error: "Not Found",
        message: "App version config not found",
      });
    }

    const {
      platform,
      latestVersion,
      minSupportedVersion,
      forceUpdate,
      updateTitle,
      updateMessage,
      storeUrl,
      isActive,
    } = req.body;

    const nextLatest = latestVersion !== undefined ? latestVersion : appVersion.latestVersion;
    const nextMin =
      minSupportedVersion !== undefined ? minSupportedVersion : appVersion.minSupportedVersion;

    if (!isValidVersion(nextLatest) || !isValidVersion(nextMin)) {
      return res.status(400).json({
        error: "Bad Request",
        message: "latestVersion and minSupportedVersion must be valid version strings (e.g., 1.4.0)",
      });
    }

    if (compareVersions(nextMin, nextLatest) > 0) {
      return res.status(400).json({
        error: "Bad Request",
        message: "minSupportedVersion cannot be greater than latestVersion",
      });
    }

    await appVersion.update({
      ...(platform !== undefined && { platform }),
      ...(latestVersion !== undefined && { latestVersion: latestVersion.trim() }),
      ...(minSupportedVersion !== undefined && { minSupportedVersion: minSupportedVersion.trim() }),
      ...(forceUpdate !== undefined && { forceUpdate }),
      ...(updateTitle !== undefined && { updateTitle }),
      ...(updateMessage !== undefined && { updateMessage }),
      ...(storeUrl !== undefined && { storeUrl }),
      ...(isActive !== undefined && { isActive }),
    });

    await logActivity(
      req,
      "update",
      "AppVersion",
      appVersion.id,
      `Updated app version config for ${appVersion.platform}: latest ${appVersion.latestVersion}, min ${appVersion.minSupportedVersion}`
    );

    return res.json({
      message: "App version config updated successfully",
      appVersion,
    });
  } catch (error) {
    return res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.deleteAppVersion = async (req, res) => {
  try {
    const { id } = req.params;
    const appVersion = await AppVersion.findByPk(id);

    if (!appVersion) {
      return res.status(404).json({
        error: "Not Found",
        message: "App version config not found",
      });
    }

    const platform = appVersion.platform;
    await appVersion.destroy();

    await logActivity(
      req,
      "delete",
      "AppVersion",
      parseInt(id, 10),
      `Deleted app version config for ${platform}`
    );

    return res.json({ message: "App version config deleted successfully" });
  } catch (error) {
    return res.status(400).json({ error: "Bad Request", message: error.message });
  }
};
