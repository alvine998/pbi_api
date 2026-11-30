const express = require("express");
const auth = require("../middleware/auth");
const CartController = require("../controllers/CartController");

const router = express.Router();

router.use(auth);
router.get("/", CartController.listCart);
router.post("/", CartController.addCartItem);
router.patch("/:productId", CartController.updateCartItem);
router.delete("/:productId", CartController.removeCartItem);
router.delete("/", CartController.clearCart);

module.exports = router;
