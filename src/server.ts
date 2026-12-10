import http from "http";
import app from "./index.js";
import { initRealtime } from "./realtime.js";

const PORT = Number(process.env.PORT) || 3000;

// Socket.IO membutuhkan HTTP server yang sama dengan Express. Saat di-deploy
// ke platform serverless (mis. Vercel) fallback polling REST tetap berjalan.
const server = http.createServer(app);
initRealtime(server);

server.listen(PORT, () => {
  console.log(`TokoKita running on port ${PORT}`);
});
