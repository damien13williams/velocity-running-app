const mongoose = require("mongoose");

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
    console.log("MongoDB connected");
  } catch {
    console.error("MongoDB connection failed. Check the database connection settings and network access.");
    process.exit(1);
  }
};

module.exports = connectDB;
