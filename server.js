
require("dotenv").config();

const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const crypto = require("crypto");
const path = require("path");
const { promisify } = require("util");

const scrypt = promisify(crypto.scrypt);
const app = express();

app.use(cors());
app.use(express.json({ limit: "5mb" }));

const PORT = process.env.PORT || 3000;

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === "true" ? { minVersion: "TLSv1.2" } : undefined,
    waitForConnections: true,
    connectionLimit: 10
});

const adminSessions = new Map();
const userSessions = new Map();

const SESSION_DURATION = 8 * 60 * 60 * 1000;
const MAX_PROFILE_IMAGE_SIZE = 1200 * 1024;

// ------------------------------------------
// PASSWORD SECURITY
// ------------------------------------------

async function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = await scrypt(password, salt, 64);
    return `${salt}:${hash.toString("hex")}`;
}

async function verifyPassword(password, storedHash) {
    const parts = storedHash.split(":");

    if (parts.length !== 2) return false;

    const [salt, originalHash] = parts;
    const originalBuffer = Buffer.from(originalHash, "hex");

    if (originalBuffer.length !== 64) return false;

    const suppliedHash = await scrypt(password, salt, 64);

    return crypto.timingSafeEqual(originalBuffer, suppliedHash);
}

// ------------------------------------------
// SESSION HELPERS
// ------------------------------------------

function getToken(req) {
    const header = req.headers.authorization || "";

    return header.startsWith("Bearer ")
        ? header.slice(7)
        : null;
}

function requireAdmin(req, res, next) {
    const token = getToken(req);
    const expiry = token ? adminSessions.get(token) : null;

    if (!expiry || expiry < Date.now()) {
        if (token) adminSessions.delete(token);

        return res.status(401).json({
            message: "Admin login required."
        });
    }

    next();
}

async function requireUser(req, res, next) {
    const token = getToken(req);
    const session = token ? userSessions.get(token) : null;

    if (!session || session.expiry < Date.now()) {
        if (token) userSessions.delete(token);

        return res.status(401).json({
            message: "Please log in to continue."
        });
    }

    try {
        const [users] = await pool.execute(
            "SELECT account_status FROM users WHERE id = ? LIMIT 1",
            [session.userId]
        );

        if (!users.length || users[0].account_status !== "active") {
            userSessions.delete(token);

            return res.status(403).json({
                message: "Your account is deactivated. Please contact BLYCESS support."
            });
        }

        req.userId = session.userId;
        next();
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            message: "Could not verify your account status."
        });
    }
}

// ------------------------------------------
// PROFILE IMAGE VALIDATION
// ------------------------------------------

function validateProfileImage(imageData) {
    if (typeof imageData !== "string") return false;

    const match = imageData.match(
        /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/
    );

    if (!match) return false;

    const imageBuffer = Buffer.from(match[2], "base64");

    if (
        imageBuffer.length === 0 ||
        imageBuffer.length > MAX_PROFILE_IMAGE_SIZE
    ) {
        return false;
    }

    const mime = match[1];

    // Check the actual image file signature.
    if (mime === "jpeg") {
        return imageBuffer[0] === 0xFF &&
            imageBuffer[1] === 0xD8 &&
            imageBuffer[2] === 0xFF;
    }

    if (mime === "png") {
        return imageBuffer.subarray(0, 8).equals(
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
        );
    }

    if (mime === "webp") {
        return imageBuffer.toString("ascii", 0, 4) === "RIFF" &&
            imageBuffer.toString("ascii", 8, 12) === "WEBP";
    }

    return false;
}

// ------------------------------------------
// HEALTH CHECK
// ------------------------------------------

app.get("/api/health", async (req, res) => {
    try {
        await pool.query("SELECT 1");

        res.json({
            message: "BLYCESS server is running.",
            database: "connected"
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Database connection failed."
        });
    }
});

// ------------------------------------------
// CUSTOMER REGISTRATION
// ------------------------------------------

app.post("/api/auth/register", async (req, res) => {
    try {
        const { name, email, phone, password } = req.body;

        const fullName = typeof name === "string" ? name.trim() : "";
        const cleanEmail = typeof email === "string"
            ? email.trim().toLowerCase()
            : "";
        const cleanPhone = typeof phone === "string" ? phone.trim() : "";

        if (
            !fullName ||
            fullName.length > 150 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
            cleanEmail.length > 255 ||
            !cleanPhone ||
            cleanPhone.length > 30 ||
            typeof password !== "string" ||
            password.length < 8 ||
            password.length > 128
        ) {
            return res.status(400).json({
                message: "Please provide valid details. Password must be at least 8 characters."
            });
        }

        const passwordHash = await hashPassword(password);

        const [result] = await pool.execute(
            `INSERT INTO users
            (full_name, email, phone, password_hash)
            VALUES (?, ?, ?, ?)`,
            [fullName, cleanEmail, cleanPhone, passwordHash]
        );

        const token = crypto.randomBytes(32).toString("hex");

        userSessions.set(token, {
            userId: result.insertId,
            expiry: Date.now() + SESSION_DURATION
        });

        res.status(201).json({
            message: "Your BLYCESS account has been created successfully.",
            token,
            user: {
                id: result.insertId,
                name: fullName,
                email: cleanEmail,
                phone: cleanPhone
            }
        });

    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                message: "An account with this email already exists."
            });
        }

        console.error(error);

        res.status(500).json({
            message: "Could not create your account."
        });
    }
});

// ------------------------------------------
// CUSTOMER LOGIN
// ------------------------------------------

app.post("/api/auth/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        const cleanEmail = typeof email === "string"
            ? email.trim().toLowerCase()
            : "";

        if (
            !cleanEmail ||
            typeof password !== "string" ||
            !password
        ) {
            return res.status(400).json({
                message: "Enter your email and password."
            });
        }

        const [users] = await pool.execute(
            `SELECT id, full_name, email, phone, password_hash, account_status
             FROM users
             WHERE email = ?
             LIMIT 1`,
            [cleanEmail]
        );

        if (users.length === 0) {
            return res.status(401).json({
                message: "Incorrect email or password."
            });
        }

        const user = users[0];

        const passwordMatches = await verifyPassword(
            password,
            user.password_hash
        );

        if (!passwordMatches) {
            return res.status(401).json({
                message: "Incorrect email or password."
            });
        }

        if (user.account_status !== "active") {
            return res.status(403).json({
                message: "Your BLYCESS account has been deactivated. Please contact support."
            });
        }

        const token = crypto.randomBytes(32).toString("hex");

        userSessions.set(token, {
            userId: user.id,
            expiry: Date.now() + SESSION_DURATION
        });

        res.json({
            message: "Login successful.",
            token,
            user: {
                id: user.id,
                name: user.full_name,
                email: user.email,
                phone: user.phone
            }
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Login failed. Please try again."
        });
    }
});

// ------------------------------------------
// CUSTOMER ACCOUNT DETAILS
// ------------------------------------------

app.get("/api/auth/me", requireUser, async (req, res) => {
    try {
        await pool.execute(
            `UPDATE users
             SET membership_type = 'standard',
                 membership_status = 'expired'
             WHERE id = ?
               AND membership_type = 'premium'
               AND membership_expires_at IS NOT NULL
               AND membership_expires_at <= NOW()`,
            [req.userId]
        );

        const [users] = await pool.execute(
            `SELECT id, full_name, email, phone,
                    created_at, profile_image,
                    membership_type, membership_status,
                    membership_expires_at
             FROM users
             WHERE id = ?
             LIMIT 1`,
            [req.userId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: "Account not found."
            });
        }

        const user = users[0];

        res.json({
            id: user.id,
            name: user.full_name,
            email: user.email,
            phone: user.phone,
            createdAt: user.created_at,
            profileImage: user.profile_image,
            membershipType: user.membership_type,
            membershipStatus: user.membership_status,
            membershipExpiresAt: user.membership_expires_at
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not load account details."
        });
    }
});

// ------------------------------------------
// UPLOAD OR REPLACE PROFILE PICTURE
// ------------------------------------------

app.put("/api/auth/profile-picture", requireUser, async (req, res) => {
    try {
        const { imageData } = req.body;

        if (!validateProfileImage(imageData)) {
            return res.status(400).json({
                message: "Invalid image. Use a JPEG, PNG or WebP image under 1.2 MB."
            });
        }

        await pool.execute(
            "UPDATE users SET profile_image = ? WHERE id = ?",
            [imageData, req.userId]
        );

        res.json({
            message: "Your profile picture has been saved successfully."
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not save your profile picture."
        });
    }
});

// ------------------------------------------
// REMOVE PROFILE PICTURE
// ------------------------------------------

app.delete("/api/auth/profile-picture", requireUser, async (req, res) => {
    try {
        await pool.execute(
            "UPDATE users SET profile_image = NULL WHERE id = ?",
            [req.userId]
        );

        res.json({
            message: "Your profile picture has been removed."
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not remove your profile picture."
        });
    }
});

// ------------------------------------------
// UPDATE CUSTOMER PROFILE
// ------------------------------------------

app.put("/api/auth/profile", requireUser, async (req, res) => {
    try {
        const { name, phone } = req.body;

        const fullName = typeof name === "string" ? name.trim() : "";
        const cleanPhone = typeof phone === "string" ? phone.trim() : "";

        if (
            !fullName ||
            fullName.length > 150 ||
            !cleanPhone ||
            cleanPhone.length > 30
        ) {
            return res.status(400).json({
                message: "Please enter a valid name and phone number."
            });
        }

        await pool.execute(
            "UPDATE users SET full_name = ?, phone = ? WHERE id = ?",
            [fullName, cleanPhone, req.userId]
        );

        res.json({
            message: "Your profile has been updated successfully."
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not update your profile."
        });
    }
});

// ------------------------------------------
// CHANGE CUSTOMER PASSWORD
// ------------------------------------------

app.post("/api/auth/change-password", requireUser, async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        if (
            typeof currentPassword !== "string" ||
            typeof newPassword !== "string" ||
            newPassword.length < 8 ||
            newPassword.length > 128
        ) {
            return res.status(400).json({
                message: "Your new password must contain at least 8 characters."
            });
        }

        const [users] = await pool.execute(
            "SELECT password_hash FROM users WHERE id = ? LIMIT 1",
            [req.userId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: "Account not found."
            });
        }

        const matches = await verifyPassword(
            currentPassword,
            users[0].password_hash
        );

        if (!matches) {
            return res.status(401).json({
                message: "Your current password is incorrect."
            });
        }

        const newHash = await hashPassword(newPassword);

        await pool.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            [newHash, req.userId]
        );

        res.json({
            message: "Your password has been changed successfully."
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not change your password."
        });
    }
});

// ------------------------------------------
// CUSTOMER LOGOUT
// ------------------------------------------

app.post("/api/auth/logout", requireUser, (req, res) => {
    const token = getToken(req);

    if (token) userSessions.delete(token);

    res.json({
        message: "You have been logged out."
    });
});

// ------------------------------------------
// SUBMIT PRODUCT
// ------------------------------------------

app.post("/api/products", requireUser, async (req, res) => {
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
    (user_id, name, price, category, description, location,
     seller_phone, image_data, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [
        req.userId,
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

        res.status(500).json({
            message: "Could not submit product."
        });
    }
});
// ------------------------------------------
// CUSTOMER VIEW OWN ADVERTS
// ------------------------------------------

app.get("/api/auth/my-products", requireUser, async (req, res) => {
    try {
        const [products] = await pool.execute(
            `SELECT id, name, price, category, description,
                    location, seller_phone, image_data, status, created_at
             FROM products
             WHERE user_id = ?
             ORDER BY created_at DESC`,
            [req.userId]
        );

        res.json(products);

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not load your advertisements."
        });
    }
});
// ------------------------------------------
// CUSTOMER WISHLIST
// ------------------------------------------

// LOAD SAVED PRODUCTS
app.get("/api/auth/wishlist", requireUser, async (req, res) => {
    try {
        const [products] = await pool.execute(
            `SELECT p.id, p.name, p.price, p.category, p.description,
                    p.location, p.seller_phone, p.image_data,
                    p.status, p.created_at, sp.created_at AS saved_at
             FROM saved_products sp
             INNER JOIN products p ON p.id = sp.product_id
             WHERE sp.user_id = ?
             ORDER BY sp.created_at DESC`,
            [req.userId]
        );

        res.json(products);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Could not load your wishlist."
        });
    }
});

// SAVE AN APPROVED PRODUCT
app.post("/api/auth/wishlist/:productId", requireUser, async (req, res) => {
    try {
        const productId = Number(req.params.productId);

        if (!Number.isSafeInteger(productId) || productId <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const [products] = await pool.execute(
            "SELECT id FROM products WHERE id = ? AND status = ?",
            [productId, "approved"]
        );

        if (products.length === 0) {
            return res.status(404).json({
                message: "This product is unavailable."
            });
        }

        await pool.execute(
            `INSERT IGNORE INTO saved_products (user_id, product_id)
             VALUES (?, ?)`,
            [req.userId, productId]
        );

        res.status(200).json({
            message: "Product saved to your wishlist."
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Could not save this product."
        });
    }
});

// REMOVE A SAVED PRODUCT
app.delete("/api/auth/wishlist/:productId", requireUser, async (req, res) => {
    try {
        const productId = Number(req.params.productId);

        if (!Number.isSafeInteger(productId) || productId <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        await pool.execute(
            "DELETE FROM saved_products WHERE user_id = ? AND product_id = ?",
            [req.userId, productId]
        );

        res.json({
            message: "Product removed from your wishlist."
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Could not remove this product."
        });
    }
});

// ------------------------------------------

// ------------------------------------------
// PRODUCT RATINGS AND REVIEWS
// ------------------------------------------

app.get("/api/products/:id/reviews", async (req, res) => {
    try {
        const productId = Number(req.params.id);

        if (!Number.isSafeInteger(productId) || productId <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const [products] = await pool.execute(
            "SELECT id FROM products WHERE id = ? AND status = ?",
            [productId, "approved"]
        );

        if (products.length === 0) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        const [reviews] = await pool.execute(
            `SELECT
                r.id,
                r.rating,
                r.comment,
                r.created_at,
                u.full_name AS reviewer_name
             FROM product_reviews r
             INNER JOIN users u ON u.id = r.user_id
             WHERE r.product_id = ?
             ORDER BY r.created_at DESC`,
            [productId]
        );

        const [summary] = await pool.execute(
            `SELECT
                COUNT(*) AS review_count,
                COALESCE(AVG(rating), 0) AS average_rating
             FROM product_reviews
             WHERE product_id = ?`,
            [productId]
        );

        res.json({
            summary: summary[0],
            reviews
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not load product reviews."
        });
    }
});

app.post("/api/products/:id/reviews", requireUser, async (req, res) => {
    try {
        const productId = Number(req.params.id);
        const rating = Number(req.body.rating);
        const comment = typeof req.body.comment === "string"
            ? req.body.comment.trim()
            : "";

        if (!Number.isSafeInteger(productId) || productId <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return res.status(400).json({
                message: "Rating must be between 1 and 5 stars."
            });
        }

        if (comment.length > 2000) {
            return res.status(400).json({
                message: "Review must not exceed 2000 characters."
            });
        }

        const [products] = await pool.execute(
            `SELECT id, user_id, name
             FROM products
             WHERE id = ? AND status = ?`,
            [productId, "approved"]
        );

        if (products.length === 0) {
            return res.status(404).json({
                message: "Product not found or not approved."
            });
        }

        if (
            products[0].user_id !== null &&
            Number(products[0].user_id) === Number(req.userId)
        ) {
            return res.status(403).json({
                message: "You cannot review your own product."
            });
        }

        await pool.execute(
            `INSERT INTO product_reviews
                (product_id, user_id, rating, comment)
             VALUES (?, ?, ?, ?)`,
            [productId, req.userId, rating, comment || null]
        );

        const sellerId = products[0].user_id;

        if (sellerId && Number(sellerId) !== Number(req.userId)) {
            try {
                await pool.execute(
                    `INSERT INTO notifications (user_id, type, title, message, link)
                     VALUES (?, ?, ?, ?, ?)`,
                    [
                        sellerId,
                        "new_review",
                        "New review on your advert",
                        `Someone rated "${products[0].name}" ${rating} out of 5 stars.`,
                        "/account.html"
                    ]
                );
            } catch (notificationError) {
                console.error("Could not create review notification:", notificationError);
            }
        }

        res.status(201).json({
            message: "Your review was submitted successfully."
        });

    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                message: "You have already reviewed this product."
            });
        }

        console.error(error);

        res.status(500).json({
            message: "Could not submit your review."
        });
    }
});

// PUBLIC MARKETPLACE
// ------------------------------------------

app.get("/api/products", async (req, res) => {
    try {
        const [products] = await pool.execute(
            `SELECT
                p.id,
                p.name,
                p.price,
                p.category,
                p.description,
                p.location,
                p.seller_phone,
                p.image_data,
                p.status,
                p.created_at,
                CASE
                    WHEN p.is_featured = 1 AND p.featured_until > NOW() THEN 1
                    ELSE 0
                END AS is_featured,
                CASE
                    WHEN p.is_featured = 1 AND p.featured_until > NOW() THEN p.featured_until
                    ELSE NULL
                END AS featured_until,
                (
                    SELECT COUNT(*)
                    FROM product_reviews pr
                    WHERE pr.product_id = p.id
                ) AS review_count,
                COALESCE((
                    SELECT AVG(pr.rating)
                    FROM product_reviews pr
                    WHERE pr.product_id = p.id
                ), 0) AS average_rating,
                p.user_id AS seller_id,
                u.full_name AS seller_name,
                u.profile_image AS seller_profile_image,
                CASE
                    WHEN u.membership_type = "premium"
                     AND u.membership_status = "active"
                     AND (
                        u.membership_expires_at IS NULL
                        OR u.membership_expires_at > NOW()
                     )
                    THEN "premium"
                    ELSE "standard"
                END AS seller_membership
             FROM products p
             LEFT JOIN users u ON p.user_id = u.id
             WHERE p.status = "approved"
             ORDER BY p.created_at DESC`
        );

        res.json(products);

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not load products."
        });
    }
});

// ------------------------------------------
// ------------------------------------------
// PUBLIC SELLER PROFILES
// ------------------------------------------

app.get("/api/sellers/:id", async (req, res) => {
    try {
        const sellerId = Number(req.params.id);

        if (!Number.isSafeInteger(sellerId) || sellerId <= 0) {
            return res.status(400).json({
                message: "Invalid seller ID."
            });
        }

        const [sellers] = await pool.execute(
            `SELECT
                id,
                full_name,
                profile_image,
                membership_type,
                membership_status,
                membership_expires_at,
                created_at
             FROM users
             WHERE id = ?
             LIMIT 1`,
            [sellerId]
        );

        if (!sellers.length) {
            return res.status(404).json({
                message: "Seller not found."
            });
        }

        const seller = sellers[0];

        const isPremium =
            seller.membership_type === "premium" &&
            seller.membership_status === "active" &&
            (
                !seller.membership_expires_at ||
                new Date(seller.membership_expires_at) > new Date()
            );

        const [products] = await pool.execute(
            `SELECT
                id,
                name,
                price,
                category,
                description,
                location,
                seller_phone,
                image_data,
                status,
                created_at
             FROM products
             WHERE user_id = ?
               AND status = "approved"
             ORDER BY created_at DESC`,
            [sellerId]
        );

        res.json({
            seller: {
                id: seller.id,
                name: seller.full_name,
                profileImage: seller.profile_image,
                membershipType: isPremium ? "premium" : "standard",
                createdAt: seller.created_at
            },
            products
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not load seller profile."
        });
    }
});

// ------------------------------------------
// NOTIFICATION CENTER
// ------------------------------------------

app.get("/api/notifications", requireUser, async (req, res) => {
    try {
        const [notifications] = await pool.execute(
            `SELECT id, type, title, message, link, is_read, created_at
             FROM notifications
             WHERE user_id = ?
             ORDER BY created_at DESC, id DESC
             LIMIT 50`,
            [req.userId]
        );

        const [counts] = await pool.execute(
            `SELECT COUNT(*) AS unread_count
             FROM notifications
             WHERE user_id = ? AND is_read = 0`,
            [req.userId]
        );

        res.json({
            notifications,
            unreadCount: Number(counts[0].unread_count)
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Could not load notifications."
        });
    }
});

app.patch("/api/notifications/:id/read", requireUser, async (req, res) => {
    try {
        const notificationId = Number(req.params.id);

        if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
            return res.status(400).json({
                message: "Invalid notification ID."
            });
        }

        const [existing] = await pool.execute(
            "SELECT id FROM notifications WHERE id = ? AND user_id = ? LIMIT 1",
            [notificationId, req.userId]
        );

        if (!existing.length) {
            return res.status(404).json({
                message: "Notification not found."
            });
        }

        await pool.execute(
            "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
            [notificationId, req.userId]
        );

        res.json({
            message: "Notification marked as read."
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Could not update notification."
        });
    }
});

app.patch("/api/notifications/read-all", requireUser, async (req, res) => {
    try {
        await pool.execute(
            "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0",
            [req.userId]
        );

        res.json({
            message: "All notifications marked as read."
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Could not update notifications."
        });
    }
});

// ADMIN LOGIN


// ------------------------------------------

app.post("/api/admin/login", (req, res) => {
    const suppliedPassword = req.body?.password;
    const expectedPassword = process.env.ADMIN_PASSWORD;

    if (
        typeof suppliedPassword !== "string" ||
        typeof expectedPassword !== "string" ||
        !expectedPassword
    ) {
        return res.status(400).json({
            message: "Admin login is not configured."
        });
    }

    const supplied = Buffer.from(suppliedPassword);
    const expected = Buffer.from(expectedPassword);

    if (
        supplied.length !== expected.length ||
        !crypto.timingSafeEqual(supplied, expected)
    ) {
        return res.status(401).json({
            message: "Incorrect admin password."
        });
    }

    const token = crypto.randomBytes(32).toString("hex");

    adminSessions.set(token, Date.now() + SESSION_DURATION);

    res.json({
        message: "Admin login successful.",
        token
    });
});

// ------------------------------------------
// ADMIN VIEW REGISTERED CUSTOMERS
// ------------------------------------------

app.get("/api/admin/customers", requireAdmin, async (req, res) => {
    try {
        const [customers] = await pool.execute(
           `SELECT
    id,
    full_name,
    email,
    phone,
    created_at,
    membership_type,
    membership_status,
    membership_expires_at,
    account_status
 FROM users
 ORDER BY created_at DESC`
        );

        res.json(customers);

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not load registered customers."
        });
    }
});

// ------------------------------------------
// ------------------------------------------
// ADMIN ACTIVATE OR DEACTIVATE CUSTOMER ACCOUNT
// ------------------------------------------

app.patch("/api/admin/customers/:id/status", requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { status } = req.body;

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ message: "Invalid customer ID." });
        }

        if (!["active", "deactivated"].includes(status)) {
            return res.status(400).json({ message: "Invalid account status." });
        }

        const [customers] = await pool.execute(
            "SELECT id, account_status FROM users WHERE id = ? LIMIT 1",
            [id]
        );

        if (!customers.length) {
            return res.status(404).json({ message: "Customer not found." });
        }

        await pool.execute(
            "UPDATE users SET account_status = ? WHERE id = ?",
            [status, id]
        );

        if (status === "deactivated") {
            for (const [token, session] of userSessions.entries()) {
                if (session.userId === id) {
                    userSessions.delete(token);
                }
            }
        }

        if (customers[0].account_status !== status) {
            try {
                await pool.execute(
                    `INSERT INTO notifications (user_id, type, title, message, link)
                     VALUES (?, ?, ?, ?, ?)`,
                    [
                        id,
                        "account_status",
                        status === "deactivated"
                            ? "Account deactivated"
                            : "Account reactivated",
                        status === "deactivated"
                            ? "Your BLYCESS account has been deactivated. Please contact BLYCESS support for assistance."
                            : "Your BLYCESS account has been reactivated. You can now access your account again.",
                        "/account.html"
                    ]
                );
            } catch (notificationError) {
                console.error("Could not create account status notification:", notificationError);
            }
        }

        res.json({
            message: status === "deactivated"
                ? "Customer account deactivated successfully."
                : "Customer account reactivated successfully."
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Could not update customer account status."
        });
    }
});

// ------------------------------------------
// ADMIN MANAGE CUSTOMER MEMBERSHIP
// ------------------------------------------

app.patch("/api/admin/customers/:id/membership", requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { membershipType, plan, paymentVerified } = req.body;

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ message: "Invalid customer ID." });
        }

        if (!["premium", "standard"].includes(membershipType)) {
            return res.status(400).json({ message: "Invalid membership type." });
        }

        const [customers] = await pool.execute(
            "SELECT id FROM users WHERE id = ?", [id]
        );

        if (customers.length === 0) {
            return res.status(404).json({ message: "Customer not found." });
        }

        if (membershipType === "premium") {
            if (paymentVerified !== true) {
                return res.status(400).json({
                    message: "Payment must be verified before activation."
                });
            }

            const durations = { monthly: 30, yearly: 365 };

            if (!durations[plan]) {
                return res.status(400).json({ message: "Invalid Premium plan." });
            }

            await pool.execute(
                "UPDATE users SET membership_type = ?, membership_status = ?, membership_expires_at = DATE_ADD(CASE WHEN membership_type = ? AND membership_status = ? AND membership_expires_at > NOW() THEN membership_expires_at ELSE NOW() END, INTERVAL ? DAY) WHERE id = ?",
                ["premium", "active", "premium", "active", durations[plan], id]
            );

            try {
                await pool.execute(
                    `INSERT INTO notifications (user_id, type, title, message, link)
                     VALUES (?, ?, ?, ?, ?)`,
                    [
                        id,
                        "membership",
                        "BLYCESS Premium activated!",
                        `Your ${plan} BLYCESS Premium membership has been activated successfully.`,
                        "/account.html"
                    ]
                );
            } catch (notificationError) {
                console.error("Could not create Premium notification:", notificationError);
            }

            return res.json({
                message: "Premium membership activated successfully."
            });
        }

        await pool.execute(
            "UPDATE users SET membership_type = ?, membership_status = ?, membership_expires_at = NULL WHERE id = ?",
            ["standard", "active", id]
        );

        try {
            await pool.execute(
                `INSERT INTO notifications (user_id, type, title, message, link)
                 VALUES (?, ?, ?, ?, ?)`,
                [
                    id,
                    "membership",
                    "Membership updated",
                    "Your BLYCESS account is now on Standard membership.",
                    "/account.html"
                ]
            );
        } catch (notificationError) {
            console.error("Could not create Standard membership notification:", notificationError);
        }

        res.json({
            message: "Customer returned to Standard membership."
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Could not update customer membership."
        });
    }
});

// ------------------------------------------

// ADMIN VIEW PRODUCTS
// ------------------------------------------

app.get("/api/admin/products", requireAdmin, async (req, res) => {
    try {
        const status = req.query.status;

        let sql = `
            SELECT
                p.*,
                u.full_name AS customer_name,
                u.email AS customer_email,
                u.phone AS customer_phone
            FROM products p
            LEFT JOIN users u ON p.user_id = u.id
            ORDER BY p.created_at DESC
        `;

        let params = [];

        if (["pending", "approved", "rejected"].includes(status)) {
            sql = `
                SELECT
                    p.*,
                    u.full_name AS customer_name,
                    u.email AS customer_email,
                    u.phone AS customer_phone
                FROM products p
                LEFT JOIN users u ON p.user_id = u.id
                WHERE p.status = ?
                ORDER BY p.created_at DESC
            `;

            params = [status];
        }

        const [products] = await pool.execute(sql, params);

        res.json(products);

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not load admin products."
        });
    }
});

// ------------------------------------------
// ADMIN APPROVE OR REJECT PRODUCTS
// ------------------------------------------

app.patch("/api/admin/products/:id/status", requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { status } = req.body;

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        if (!["approved", "rejected"].includes(status)) {
            return res.status(400).json({
                message: "Invalid product status."
            });
        }

        const [products] = await pool.execute(
            "SELECT user_id, name, status FROM products WHERE id = ? LIMIT 1",
            [id]
        );

        if (!products.length) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        const product = products[0];

        await pool.execute(
            "UPDATE products SET status = ? WHERE id = ?",
            [status, id]
        );

        if (product.user_id && product.status !== status) {
            try {
                const title = status === "approved"
                    ? "Your advert has been approved!"
                    : "Your advert needs attention";

                const message = status === "approved"
                    ? `Your advert "${product.name}" has been approved and is now visible on BLYCESS.`
                    : `Your advert "${product.name}" has been rejected. Please review it and contact BLYCESS support if you need assistance.`;

                await pool.execute(
                    `INSERT INTO notifications (user_id, type, title, message, link)
                     VALUES (?, ?, ?, ?, ?)`,
                    [
                        product.user_id,
                        "product_status",
                        title,
                        message,
                        "/account.html"
                    ]
                );
            } catch (notificationError) {
                console.error("Could not create advert notification:", notificationError);
            }
        }

        res.json({
            message: `Product ${status} successfully.`
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Could not update product."
        });
    }
});

// ------------------------------------------
// ------------------------------------------
// ADMIN FEATURE OR UNFEATURE PRODUCT
// ------------------------------------------

app.patch("/api/admin/products/:id/featured", requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { isFeatured, featuredUntil } = req.body;

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ message: "Invalid product ID." });
        }

        if (typeof isFeatured !== "boolean") {
            return res.status(400).json({ message: "Invalid featured status." });
        }

        const [products] = await pool.execute(
            "SELECT id, name, status FROM products WHERE id = ? LIMIT 1",
            [id]
        );

        if (!products.length) {
            return res.status(404).json({ message: "Product not found." });
        }

        if (isFeatured && products[0].status !== "approved") {
            return res.status(400).json({
                message: "Only approved adverts can be featured."
            });
        }

        if (isFeatured) {
            if (!featuredUntil || !Number.isFinite(Date.parse(featuredUntil))) {
                return res.status(400).json({
                    message: "A valid featured expiry date is required."
                });
            }

            const expiry = new Date(featuredUntil);

            if (expiry <= new Date()) {
                return res.status(400).json({
                    message: "Featured expiry must be in the future."
                });
            }

            await pool.execute(
                "UPDATE products SET is_featured = 1, featured_until = ? WHERE id = ?",
                [expiry, id]
            );
        } else {
            await pool.execute(
                "UPDATE products SET is_featured = 0, featured_until = NULL WHERE id = ?",
                [id]
            );
        }

        res.json({
            message: isFeatured
                ? "Advert featured successfully."
                : "Featured status removed successfully."
        });

    } catch (error) {
        console.error("Featured advert error:", error);
        res.status(500).json({
            message: "Could not update featured advert."
        });
    }
});

// ADMIN DELETE PRODUCT ADVERT
// ------------------------------------------

app.delete("/api/admin/products/:id", requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const [result] = await pool.execute(
            "DELETE FROM products WHERE id = ?",
            [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        res.json({
            message: "Product advert deleted successfully."
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Could not delete product advert."
        });
    }
});

// ------------------------------------------
// PROTECT PRIVATE PROJECT FILES
// ------------------------------------------

app.use((req, res, next) => {
    const blocked = [
        "/.git",
        "/node_modules",
        "/.env",
        "/server.js",
        "/package.json",
        "/package-lock.json"
    ];

    if (blocked.some(item =>
        req.path === item || req.path.startsWith(item + "/")
    )) {
        return res.status(404).send("Not found");
    }

    next();
});

// ------------------------------------------
// SERVE WEBSITE
// ------------------------------------------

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
