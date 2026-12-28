import express, { Application, Request, Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import morgan from "morgan";
import path from "path";
import fs from "fs";
import notFound from "./errors/notFound";
import globalErrorHandler from "./errors/globalErrorhandler";
import router from "./app/routes";
import config from "./app/config";

const app: Application = express();

const allowedOrigins = Array.from(
    new Set([config.client_url, "http://localhost:3000"].filter(Boolean))
);

const corsOptions = {
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
};

app.use(helmet());
app.use(morgan(config.node_env === "production" ? "combined" : "dev"));
app.use(cors(corsOptions));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "../public"), { index: false }));
// Only expose non-sensitive public uploads. Patient reports stay in private storage and require auth.
app.use("/uploads/public", express.static(path.resolve(process.cwd(), config.upload.dir, "public")));

app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json({
        success: true,
        status: "ok",
        environment: config.node_env,
        timestamp: new Date().toISOString(),
    });
});

app.get("/", (_req: Request, res: Response) => {
    const indexPath = path.join(__dirname, "../public/index.html");
    fs.readFile(indexPath, "utf8", (err, html) => {
        if (err) {
            return res.status(500).send("Error loading status page");
        }
        const env = config.node_env;
        const formattedEnv = env.charAt(0).toUpperCase() + env.slice(1).toLowerCase();
        const modifiedHtml = html.replace("{{NODE_ENV}}", formattedEnv).replace("{{PORT}}", String(config.port));

        res.send(modifiedHtml);
    });
});

app.use("/api/v1", router);

app.use(notFound);
app.use(globalErrorHandler);

export default app;
