import "reflect-metadata";
import { DataSource } from "typeorm";
import * as dotenv from "dotenv";
import path from "path";

dotenv.config();

const isProd = process.env.NODE_ENV === "production";

// Notice: we return just strings here, not trying to use glob.sync()
const entitiesPath = isProd
  ? path.join(__dirname, "/entities/**/*.js")
  : path.join(__dirname, "/entities/**/*.ts");

export const AppDataSource = new DataSource({
  type: "postgres",
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || "5432"),
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE,
  entities: [entitiesPath],    // just string path(s)
  migrations: [path.join(__dirname, "/migrations/*.{ts,js}")],
  synchronize: false,
  logging: ["error", "query"],
  ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : undefined,
});
