import { createApp } from "./app.js";
import { config } from "./config.js";
import { getDb } from "./db/index.js";

// Initialize database and run migrations on boot
getDb();

const app = createApp();
app.listen(config.port, () => {
  console.log(`OmniChat AI API listening on http://localhost:${config.port} (${config.nodeEnv})`);
});
