const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const swaggerUi = require("swagger-ui-express");
require("dotenv").config();
const sequelize = require("./config/database");
const swaggerSpec = require("./config/swagger");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors({ origin: "*" }));
app.use(morgan("dev"));
// Signature verification requires the original bytes before JSON parsing.
app.use("/v1/payments/poketo", require("./routes/poketo"));
app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ extended: true, limit: "200mb" }));
app.use("/uploads", express.static("uploads")); // legacy files from before R2 migration

// Swagger Documentation
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Routes
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const productRoutes = require("./routes/products");
const aspirationRoutes = require("./routes/aspirations");
const newsRoutes = require("./routes/news");
const forumRoutes = require("./routes/forum");
const pollRoutes = require("./routes/polls");
const notificationRoutes = require("./routes/notifications");
const chatRoutes = require("./routes/chat");
const activityRoutes = require("./routes/activity");
const voucherRoutes = require("./routes/vouchers");
const discountRoutes = require("./routes/discounts");
const transactionRoutes = require("./routes/transactions");
const cartRoutes = require("./routes/cart");
const productCategoryRoutes = require("./routes/productCategories");
const uploadRoutes = require("./routes/upload");
const dashboardRoutes = require("./routes/dashboard");
const eventRoutes = require("./routes/events");
const mediaRoutes = require("./routes/media");
const socialMediaRoutes = require("./routes/socialMedia");
const accountDeletionRoutes = require("./routes/accountDeletion");
const kycRoutes = require("./routes/kyc");
const appVersionRoutes = require("./routes/appVersion");
const volunteerRoutes = require("./routes/volunteers");
const AccountDeletionController = require("./controllers/AccountDeletionController");

// Health check and API info
app.get("/", (req, res) => {
  res.json({
    name: "PBI API",
    version: "1.0.0",
    status: "running",
    documentation: "/api-docs",
    apiPrefix: "/v1",
  });
});
app.get("/account-deletion", AccountDeletionController.getPolicyPage);

app.use("/v1/auth", authRoutes);
app.use("/v1/account-deletion", accountDeletionRoutes);
app.use("/v1/users", userRoutes);
app.use("/v1/products", productRoutes);
app.use("/v1/aspirations", aspirationRoutes);
app.use("/v1/news", newsRoutes);
app.use("/v1/forum", forumRoutes);
app.use("/v1/polls", pollRoutes);
app.use("/v1/notifications", notificationRoutes);
app.use("/v1/chat", chatRoutes);
app.use("/v1/activity-log", activityRoutes);
app.use("/v1/vouchers", voucherRoutes);
app.use("/v1/discounts", discountRoutes);
app.use("/v1/transactions", transactionRoutes);
app.use("/v1/cart", cartRoutes);
app.use("/v1/product/categories", productCategoryRoutes);
app.use("/v1/upload", uploadRoutes);
app.use("/v1/dashboard", dashboardRoutes);
app.use("/v1/events", eventRoutes);
app.use("/v1/media", mediaRoutes);
app.use("/v1/social-media", socialMediaRoutes);
app.use("/v1/kyc", kycRoutes);
app.use("/v1/app-version", appVersionRoutes);
app.use("/v1/volunteers", volunteerRoutes);

// Error Handling Middleware
app.use((err, req, res, next) => {
  console.error(err.stack);

  if (err.type === "entity.too.large" || err.status === 413) {
    return res.status(413).json({
      error: "Payload Too Large",
      message: "Request body exceeds size limit (200mb)",
    });
  }

  res.status(err.status || 400).json({
    error: "Validation Error",
    message: err.message || "Something went wrong",
    fields: err.fields || {},
  });
});

// Database Sync and Server Initiation
sequelize
  .sync({ force: false })
  .then(() => {
    console.log("Database synced successfully");
    const server = app.listen(PORT, () => {
      console.log(`Server is running on http://localhost:${PORT}`);
      console.log(`API Base URL: https://api.pbi-dashboard.example.com/v1`);
    });
    require("./helpers/chatHub").attach(server);
    const { recoverExpired } = require("./services/martCheckout");
    const reconcile = async () => {
      try {
        await recoverExpired();
      } catch (error) {
        console.error("Poketo reconciliation failed", error.name);
      }
      setTimeout(reconcile, 60000).unref();
    };
    reconcile();
  })
  .catch((err) => {
    console.error("Unable to sync database:", err);
  });
