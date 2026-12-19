import { config } from "./config.ts";

if (config.jwtSecret.length < 16) {
  console.error("Set JWT_SECRET in server/.env to a random string of at least 16 characters.");
  process.exit(1);
}

const { app } = await import("./app.ts");
app.listen(config.port, config.host, (error?: Error) => {
  if (error) {
    console.error(`Could not start: ${error.message}`);
    process.exit(1);
  }
  console.log(`API running at http://${config.host}:${config.port}`);
});
