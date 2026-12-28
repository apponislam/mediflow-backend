import dotenv from "dotenv";
import path from "path";
import { z } from "zod";

dotenv.config({ path: path.join(process.cwd(), ".env") });

const envSchema = z.object({
    IP: z.string().default("0.0.0.0"),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().int().positive().default(5000),
    SERVER_URL: z.string().url().default("http://localhost:5000"),

    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    REDIS_URL: z.string().optional(),

    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(16).default(12),

    CLIENT_URL: z.string().url().default("http://localhost:3000"),

    UPLOAD_DIR: z.string().min(1).default("uploads"),
    MAX_REPORT_SIZE_MB: z.coerce.number().int().min(1).max(50).default(10),
    MAX_IMAGE_SIZE_MB: z.coerce.number().int().min(1).max(20).default(5),

    JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 characters"),
    JWT_ACCESS_EXPIRE: z.string().default("1d"),
    JWT_REFRESH_SECRET: z.string().min(16, "JWT_REFRESH_SECRET must be at least 16 characters"),
    JWT_REFRESH_EXPIRE: z.string().default("30d"),
    JWT_PASSWORD_RESET_SECRET: z.string().min(16, "JWT_PASSWORD_RESET_SECRET must be at least 16 characters"),

    MAIL: z.enum(["NODEMAILER", "RESEND"]).default("NODEMAILER"),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.string().default("587"),
    SMTP_SECURE: z.enum(["true", "false"]).default("false"),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),
    RESEND_FROM_EMAIL: z.string().optional(),

    INITIAL_ADMIN_NAME: z.string().optional(),
    INITIAL_ADMIN_EMAIL: z.string().email().optional(),
    INITIAL_ADMIN_PASSWORD: z.string().optional(),
    INITIAL_ADMIN_PHONE: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
    const details = parsed.error.issues
        .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
        .join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
}

const env = parsed.data;

const config = {
    ip: env.IP,
    node_env: env.NODE_ENV,
    port: env.PORT,
    server_url: env.SERVER_URL,

    database_url: env.DATABASE_URL,
    redis_url: env.REDIS_URL,

    bcrypt_salt_rounds: env.BCRYPT_SALT_ROUNDS,

    client_url: env.CLIENT_URL,

    upload: {
        dir: env.UPLOAD_DIR,
        max_report_size_mb: env.MAX_REPORT_SIZE_MB,
        max_image_size_mb: env.MAX_IMAGE_SIZE_MB,
    },

    jwt_access_secret: env.JWT_ACCESS_SECRET,
    jwt_access_expire: env.JWT_ACCESS_EXPIRE,
    jwt_refresh_secret: env.JWT_REFRESH_SECRET,
    jwt_refresh_expire: env.JWT_REFRESH_EXPIRE,
    jwt_password_reset_secret: env.JWT_PASSWORD_RESET_SECRET,

    mail: {
        driver: env.MAIL,
        smtp_host: env.SMTP_HOST,
        smtp_port: env.SMTP_PORT,
        smtp_secure: env.SMTP_SECURE,
        smtp_user: env.SMTP_USER,
        smtp_pass: env.SMTP_PASS,
        resend_api_key: env.RESEND_API_KEY,
        from_email: env.RESEND_FROM_EMAIL,
    },

    initial_admin_name: env.INITIAL_ADMIN_NAME,
    initial_admin_email: env.INITIAL_ADMIN_EMAIL,
    initial_admin_password: env.INITIAL_ADMIN_PASSWORD,
    initial_admin_phone: env.INITIAL_ADMIN_PHONE,
} as const;

export default config;
