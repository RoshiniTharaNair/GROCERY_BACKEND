import "reflect-metadata";
import { handler } from "./handler";

(async () => {
  try {
    const result = await handler();
    console.log("Handler result:", result);
  } catch (err) {
    console.error("Handler error:", err);
  }
})();
