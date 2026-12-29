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
import { apiRateLimiter } from "./app/middlewares/rateLimit";
import openapiSpec from "./docs/openapi.json";

const app: Application = express();

const allowedOrigins = Array.from(
    new Set(
        [
            config.client_url,
            config.server_url,
            "https://mediflow.apponislam.top",
            "https://mediflowapi.apponislam.top",
            "http://localhost:3000",
            "http://localhost:5000",
        ].filter(Boolean)
    )
);

const corsOptions = {
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
};

app.use(helmet({ contentSecurityPolicy: false }));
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

app.get("/api/docs/openapi.json", (_req: Request, res: Response) => {
    res.status(200).json(openapiSpec);
});

app.get("/api/docs", (_req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>MediFlow API Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  <style>
    body { margin: 0; background: #faf9f6; }
    .swagger-ui .topbar { background: #134a42; }
    .swagger-ui .topbar .download-url-wrapper .select-label { color: #faf9f6; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: "/api/docs/openapi.json",
      dom_id: "#swagger-ui",
      persistAuthorization: true,
      displayRequestDuration: true,
      filter: true,
      tryItOutEnabled: true,
      docExpansion: "list"
    });
  </script>
</body>
</html>`);
});

app.use("/api/v1", apiRateLimiter, router);

app.use(notFound);
app.use(globalErrorHandler);

export default app;
