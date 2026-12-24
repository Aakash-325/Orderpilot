import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config/config.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/error.middleware.js";
import requestLogger from "./middleware/request-logger.middleware.js";
import routes from "./routes/index.js";

const app = express();

app.set("trust proxy", 1);
app.use(helmet());
app.use(
  cors({
    origin: config.cors_origin,
    credentials: true,
  }),
);
app.use(requestLogger);
app.use(express.json());

app.get("/", (_req, res) => {
  res.send("Welcome to the OrderPilot API!");
});

app.use("/api/v1", routes);

app.use(notFoundHandler);
app.use(errorHandler);

export { app };
export default app;
