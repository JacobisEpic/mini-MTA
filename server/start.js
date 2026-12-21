import { createAPNs } from "./apns.js";
import { createService, httpServer } from "./service.js";

process.umask(0o077);
const service = createService({
  send: createAPNs(),
  database: process.env.MINIMTA_DB || "server/watches.sqlite",
});
const server = httpServer(service);
const poll = () =>
  service.tick().catch(() => console.error("Live Activity refresh failed"));
server.listen(Number(process.env.PORT || 8787), "127.0.0.1", () => {
  console.log("Live Activity service listening on loopback");
  poll();
  setInterval(poll, 30000);
});
