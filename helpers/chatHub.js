const { WebSocketServer } = require("ws");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

// Connected sockets: { ws, userId, isAdmin }
const clients = new Set();

const sessionFor = (userId) => `user-${userId}`;
const isAdminRole = (role) => !!role && role.toLowerCase() === "admin";

const send = (ws, payload) => {
  if (ws.readyState === 1) ws.send(JSON.stringify(payload));
};

/** Push an event to the owner of a session and to every connected admin. */
function broadcast(sessionId, payload) {
  for (const c of clients) {
    if (c.isAdmin || sessionFor(c.userId) === sessionId) {
      send(c.ws, { ...payload, sessionId });
    }
  }
}

function isOnline(userId) {
  for (const c of clients) if (c.userId === userId && !c.isAdmin) return true;
  return false;
}

function attach(server) {
  const wss = new WebSocketServer({ server, path: "/v1/chat/ws" });

  wss.on("connection", async (ws, req) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const token = url.searchParams.get("token");
      const decoded = jwt.verify(
        token || "",
        process.env.JWT_SECRET || "your_jwt_secret_key_here"
      );
      const user = await User.findByPk(decoded.id);
      if (!user) throw new Error("user not found");

      const client = {
        ws,
        userId: user.id,
        isAdmin: isAdminRole(user.role),
      };
      clients.add(client);
      ws.isAlive = true;
      ws.on("pong", () => (ws.isAlive = true));
      ws.on("close", () => {
        clients.delete(client);
        if (!client.isAdmin && !isOnline(client.userId)) {
          broadcast(sessionFor(client.userId), { event: "presence", online: false });
        }
      });
      ws.on("error", () => {});
      // Clients only receive; sending goes through the REST API.
      send(ws, { event: "ready", isAdmin: client.isAdmin });
      if (!client.isAdmin) {
        broadcast(sessionFor(client.userId), { event: "presence", online: true });
      }
    } catch (e) {
      ws.close(4401, "Unauthorized");
    }
  });

  // Drop dead connections
  const interval = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);
  wss.on("close", () => clearInterval(interval));

  return wss;
}

module.exports = { attach, broadcast, isOnline, sessionFor, isAdminRole };
