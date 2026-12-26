
require("dotenv").config();

console.log(
    "BLYCESS admin password loaded:",
    Boolean(process.env.ADMIN_PASSWORD)
);
const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const crypto = require("crypto");
const path = require("path");

const app = express();

app.use(cors());
app.use(express.json({ limit: "12mb" }));

const PORT = process.env.PORT || 3000;

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10
});

const adminSessions = new Map();

function getAdminToken(req) {
    const header = req.headers.authorization || "";
    return header.startsWith("Bearer ") ? header.slice(7) : null;
}

function requireAdmin(req, res, next) {
    const token = getAdminToken(req);
    const expiry = token ? adminSessions.get(token) : null;

    if (!expiry || expiry < Date.now()) {
        if (token) adminSessions.delete(token);
        return res.status(401).json({ message: "Admin login required." });
    }

    next();
}

// Database health check
app.get("/api/health", async (req, res) => {
    try {
        await pool.query("SELECT 1");
        res.json({
            message: "BLYCESS server is running.",
            database: "connected"
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Database connection failed." });
    }
});

// Submit a product for admin approval
app.post("/api/products", async (req, res) => {
    try {
        const {
            name,
            price,
            category,
            description,
            location,
            sellerPhone,
            imageData
        } = req.body;

        const numericPrice = Number(price);

        if (
            !name?.trim() ||
            !category?.trim() ||
            !sellerPhone?.trim() ||
            !Number.isFinite(numericPrice) ||
            numericPrice <= 0 ||
            typeof imageData !== "string" ||
            !imageData.startsWith("data:image/")
        ) {
            return res.status(400).json({
                message: "Please provide valid product details and an image."
            });
        }

        if (imageData.length > 10 * 1024 * 1024) {
            return res.status(413).json({
                message: "The image is too large."
            });
        }

        const [result] = await pool.execute(
            `INSERT INTO products
            (name, price, category, description, location,
             seller_phone, image_data, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
                name.trim(),
                numericPrice,
                category.trim(),
                description || "",
                location || "",
                sellerPhone.trim(),
                imageData
            ]
        );

        res.status(201).json({
            message: "Product submitted for admin approval.",
            productId: result.insertId
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Could not submit product." });
    }
});

// Public marketplace: approved products only
app.get("/api/products", async (req, res) => {
    try {
        const [products] = await pool.execute(
            `SELECT id, name, price, category, description,
                    location, seller_phone, image_data, status, created_at
             FROM products
             WHERE status = 'approved'
             ORDER BY created_at DESC`
        );

        res.json(products);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Could not load products." });
    }
});

// Admin login
app.post("/api/admin/login", (req, res) => {
    console.log("ADMIN LOGIN DIAGNOSTIC:", {
    bodyReceived: Boolean(req.body),
    passwordReceived: typeof req.body?.password === "string",
    passwordConfigured: Boolean(process.env.ADMIN_PASSWORD)
});
    const suppliedPassword = req.body?.password;
    const expectedPassword = process.env.ADMIN_PASSWORD;

    if (
        typeof suppliedPassword !== "string" ||
        typeof expectedPassword !== "string" ||
        !expectedPassword
    ) {
        return res.status(400).json({ message: "Admin login is not configured." });
    }

    const supplied = Buffer.from(suppliedPassword);
    const expected = Buffer.from(expectedPassword);

    if (
        supplied.length !== expected.length ||
        !crypto.timingSafeEqual(supplied, expected)
    ) {
        return res.status(401).json({ message: "Incorrect admin password." });
    }

    const token = crypto.randomBytes(32).toString("hex");

    adminSessions.set(token, Date.now() + 8 * 60 * 60 * 1000);

    res.json({
        message: "Admin login successful.",
        token
    });
});

// Admin: view products
app.get("/api/admin/products", requireAdmin, async (req, res) => {
    try {
        const status = req.query.status;
        let sql = "SELECT * FROM products ORDER BY created_at DESC";
        let params = [];

        if (["pending", "approved", "rejected"].includes(status)) {
            sql = "SELECT * FROM products WHERE status = ? ORDER BY created_at DESC";
            params = [status];
        }

        const [products] = await pool.execute(sql, params);
        res.json(products);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Could not load admin products." });
    }
});

// Admin: approve or reject products
app.patch("/api/admin/products/:id/status", requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { status } = req.body;

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ message: "Invalid product ID." });
        }

        if (!["approved", "rejected"].includes(status)) {
            return res.status(400).json({ message: "Invalid product status." });
        }

        const [result] = await pool.execute(
            "UPDATE products SET status = ? WHERE id = ?",
            [status, id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Product not found." });
        }

        res.json({ message: `Product ${status} successfully.` });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Could not update product." });
    }
});

// Prevent direct access to private project files
app.use((req, res, next) => {
    const blocked = [
        "/.git",
        "/node_modules",
        "/.env",
        "/server.js",
        "/package.json",
        "/package-lock.json"
    ];

    if (blocked.some(item => req.path === item || req.path.startsWith(item + "/"))) {
        return res.status(404).send("Not found");
    }

    next();
});

// Serve the website files
app.use(express.static(path.join(__dirname)));

async function startServer() {
    try {
        await pool.query("SELECT 1");

        app.listen(PORT, "0.0.0.0", () => {
            console.log("--------------------------------");
            console.log("BLYCESS SERVER IS RUNNING");
            console.log(`Local: http://localhost:${PORT}`);
            console.log("--------------------------------");
        });
    } catch (error) {
        console.error("Could not connect to MariaDB.");
        console.error(error.message);
        process.exit(1);
    }
}

startServer();
