import "dotenv/config";
import connectDB from "./db/index.js";
import { app } from "./app.js";
import { seedDatabase } from "./seed.js";

const PORT = process.env.PORT || 8000;

connectDB()
  .then(async () => {
    if (process.env.SEED_DEMO_DATA === "true") {
      try {
        await seedDatabase();
      } catch (seedErr) {
        console.error("Auto-seed failed:", seedErr);
      }
    }
    app.listen(PORT, () => {
      console.log(`Server is running at port : ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("MongoDB connection failed:", err);
    process.exit(1);
  });
