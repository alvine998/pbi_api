const { UniqueConstraintError } = require("sequelize");
const CartItem = require("../models/CartItem");
const Product = require("../models/Product");

const toCartItem = (row) => ({
  id: row.product.id,
  productId: row.product.id,
  name: row.product.name,
  price: Number(row.product.price),
  image: row.product.images?.[0] || "",
  quantity: row.quantity,
  stock: Number(row.product.stock) || 0,
});

const loadCart = async (userId) => {
  const rows = await CartItem.findAll({
    where: { userId },
    include: [{ model: Product, as: "product", required: true }],
    order: [["createdAt", "ASC"]],
  });
  return rows.map(toCartItem);
};

const listCart = async (req, res) => {
  try {
    res.json({ items: await loadCart(req.user.id) });
  } catch (error) {
    console.error("Error loading cart:", error);
    res.status(500).json({ message: "Gagal memuat keranjang." });
  }
};

const addCartItem = async (req, res) => {
  const productId = Number(req.body.productId);
  const quantity = Number(req.body.quantity ?? 1);

  if (!Number.isInteger(productId) || productId < 1 || !Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({ message: "Produk dan jumlah harus valid." });
  }

  try {
    const product = await Product.findByPk(productId);
    if (!product) return res.status(404).json({ message: "Produk tidak ditemukan." });
    if (quantity > product.stock) {
      return res.status(409).json({ message: "Jumlah melebihi stok produk." });
    }

    let item = await CartItem.findOne({ where: { userId: req.user.id, productId } });
    if (item) {
      const nextQuantity = item.quantity + quantity;
      if (nextQuantity > product.stock) {
        return res.status(409).json({ message: "Jumlah di keranjang melebihi stok produk." });
      }
      await item.update({ quantity: nextQuantity });
    } else {
      try {
        item = await CartItem.create({ userId: req.user.id, productId, quantity });
      } catch (error) {
        if (!(error instanceof UniqueConstraintError)) throw error;
        item = await CartItem.findOne({ where: { userId: req.user.id, productId } });
        const nextQuantity = item.quantity + quantity;
        if (nextQuantity > product.stock) {
          return res.status(409).json({ message: "Jumlah di keranjang melebihi stok produk." });
        }
        await item.update({ quantity: nextQuantity });
      }
    }

    res.json({ items: await loadCart(req.user.id) });
  } catch (error) {
    console.error("Error adding cart item:", error);
    res.status(500).json({ message: "Gagal menambahkan produk ke keranjang." });
  }
};

const updateCartItem = async (req, res) => {
  const productId = Number(req.params.productId);
  const quantity = Number(req.body.quantity);
  if (!Number.isInteger(productId) || productId < 1 || !Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({ message: "Produk dan jumlah harus valid." });
  }

  try {
    const item = await CartItem.findOne({ where: { userId: req.user.id, productId } });
    if (!item) return res.status(404).json({ message: "Produk tidak ada di keranjang." });

    const product = await Product.findByPk(productId);
    if (!product) {
      await item.destroy();
      return res.status(404).json({ message: "Produk sudah tidak tersedia." });
    }
    if (quantity > product.stock) {
      return res.status(409).json({ message: "Jumlah melebihi stok produk." });
    }

    await item.update({ quantity });
    res.json({ items: await loadCart(req.user.id) });
  } catch (error) {
    console.error("Error updating cart item:", error);
    res.status(500).json({ message: "Gagal memperbarui keranjang." });
  }
};

const removeCartItem = async (req, res) => {
  const productId = Number(req.params.productId);
  if (!Number.isInteger(productId) || productId < 1) {
    return res.status(400).json({ message: "Produk harus valid." });
  }

  try {
    await CartItem.destroy({ where: { userId: req.user.id, productId } });
    res.json({ items: await loadCart(req.user.id) });
  } catch (error) {
    console.error("Error removing cart item:", error);
    res.status(500).json({ message: "Gagal menghapus produk dari keranjang." });
  }
};

const clearCart = async (req, res) => {
  try {
    await CartItem.destroy({ where: { userId: req.user.id } });
    res.json({ items: [] });
  } catch (error) {
    console.error("Error clearing cart:", error);
    res.status(500).json({ message: "Gagal mengosongkan keranjang." });
  }
};

module.exports = { listCart, addCartItem, updateCartItem, removeCartItem, clearCart };
