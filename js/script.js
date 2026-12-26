
// ==========================================
// BLYCESS - MAIN JAVASCRIPT
// Connected to Node.js + MariaDB backend
// ==========================================

const API_BASE = "/api";

let allProducts = [];
let activeCategory = "All";

// ------------------------------------------
// Convert database products into card format
// ------------------------------------------

function normalizeProduct(product) {
    return {
        id: product.id,
        name: product.name,
        price: product.price,
        category: product.category,
        description: product.description || "",
        location: product.location || "",
        phone: product.seller_phone || "",
        image: product.image_data || "",
        status: product.status,
        date: product.created_at
    };
}

// ------------------------------------------
// API request helper
// ------------------------------------------

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(API_BASE + endpoint, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

// ------------------------------------------
// Format prices
// ------------------------------------------

function formatPrice(price) {
    return "KSh " + Number(price).toLocaleString("en-KE");
}

// ------------------------------------------
// Create product card
// ------------------------------------------

function createProductCard(product) {
    const card = document.createElement("div");
    card.className = "product-card";

    if (product.image) {
        const image = document.createElement("img");
        image.src = product.image;
        image.alt = product.name || "Product";
        image.className = "product-image";
        card.appendChild(image);
    }

    const details = document.createElement("div");
    details.className = "product-details";

    const name = document.createElement("h3");
    name.textContent = product.name || "Unnamed product";

    const price = document.createElement("p");
    price.className = "product-price";
    price.textContent = formatPrice(product.price);

    const location = document.createElement("p");
    location.textContent = "Location: " + (product.location || "Not specified");

    const category = document.createElement("p");
    category.textContent = "Category: " + (product.category || "Other");

    const description = document.createElement("p");
    description.textContent = product.description || "";

    const contact = document.createElement("a");
    contact.textContent = "Contact Seller on WhatsApp";
    contact.className = "whatsapp-button";
    contact.target = "_blank";
    contact.rel = "noopener noreferrer";

    const phone = String(product.phone || "").replace(/\D/g, "");

    if (/^254\d{9}$/.test(phone)) {
        contact.href =
            "https://wa.me/" + phone +
            "?text=" + encodeURIComponent(
                "Hello, I am interested in " + (product.name || "your product")
            );
    } else {
        contact.textContent = "Seller contact unavailable";
    }

    details.append(name, price, location, category, description, contact);
    card.appendChild(details);

    return card;
}

// ------------------------------------------
// Display products
// ------------------------------------------

function displayProducts(products) {
    const containers = [
        document.getElementById("productList"),
        document.getElementById("productsContainer"),
        document.getElementById("featuredProducts"),
        document.getElementById("productGrid")
    ].filter(Boolean);

    containers.forEach(container => {
        container.innerHTML = "";

        if (products.length === 0) {
            container.textContent = "No approved products available yet.";
            return;
        }

        products.forEach(product => {
            container.appendChild(createProductCard(product));
        });
    });
}

// ------------------------------------------
// Load approved products from database
// ------------------------------------------

async function loadProducts() {
    try {
        const data = await apiRequest("/products");

        allProducts = data.map(normalizeProduct);

        applyProductFilters();
    } catch (error) {
        console.error(error);

        const containers = [
            document.getElementById("productList"),
            document.getElementById("productsContainer"),
            document.getElementById("featuredProducts"),
            document.getElementById("productGrid")
        ].filter(Boolean);

        containers.forEach(container => {
            container.textContent = "Could not load products. Please refresh.";
        });
    }
}

function setupProductPage() {
    loadProducts();

    const searchInput = document.getElementById("searchInput");

    if (searchInput) {
        searchInput.addEventListener("input", applyProductFilters);
    }
}

// ------------------------------------------
// Search and category filters
// ------------------------------------------

function applyProductFilters() {
    const searchInput = document.getElementById("searchInput");
    const search = searchInput ? searchInput.value.toLowerCase().trim() : "";

    const filtered = allProducts.filter(product => {
        const matchesSearch =
            (product.name || "").toLowerCase().includes(search) ||
            (product.category || "").toLowerCase().includes(search) ||
            (product.location || "").toLowerCase().includes(search);

        const matchesCategory =
            activeCategory === "All" ||
            activeCategory === "All Items" ||
            (product.category || "").toLowerCase() ===
            activeCategory.toLowerCase();

        return matchesSearch && matchesCategory;
    });

    displayProducts(filtered);
}

function searchProducts() {
    applyProductFilters();
}

function filterCategory(category) {
    activeCategory = category;
    applyProductFilters();
}

// ------------------------------------------
// Product advertisement form
// ------------------------------------------

function setupSellForm() {
    const form = document.getElementById("sellForm");

    if (!form) return;

    const imageInput = document.getElementById("productImage");
    const preview = document.getElementById("imagePreview");
    const message = document.getElementById("formMessage");

    let imageData = "";

    if (imageInput && preview) {
        imageInput.addEventListener("change", function () {
            const file = this.files[0];

            imageData = "";
            preview.innerHTML = "";

            if (!file) return;

            if (!file.type.startsWith("image/")) {
                alert("Please select an image file.");
                this.value = "";
                return;
            }

            if (file.size > 1024 * 1024) {
                alert("Please choose an image smaller than 1 MB.");
                this.value = "";
                return;
            }

            const reader = new FileReader();

            reader.onload = function (event) {
                imageData = event.target.result;

                const img = document.createElement("img");
                img.src = imageData;
                img.alt = "Product preview";
                img.style.maxWidth = "200px";

                preview.appendChild(img);
            };

            reader.readAsDataURL(file);
        });
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();

        const name = document.getElementById("productName")?.value.trim();
        const price = document.getElementById("productPrice")?.value;
        const category = document.getElementById("productCategory")?.value;
        const description = document.getElementById("productDescription")?.value.trim();
        const location = document.getElementById("productLocation")?.value.trim();
        const phone = document.getElementById("sellerPhone")?.value.trim();

        if (!name || !price || !category || !description || !location || !phone) {
            if (message) message.textContent = "Please complete all required fields.";
            return;
        }

        if (!/^254\d{9}$/.test(phone.replace(/\D/g, ""))) {
            if (message) {
                message.textContent =
                    "Enter a valid Kenyan number, for example 254712345678.";
            }
            return;
        }

        if (!imageData) {
            if (message) message.textContent = "Please select a product image.";
            return;
        }

        const submitButton = form.querySelector('[type="submit"]');

        if (submitButton) submitButton.disabled = true;

        if (message) message.textContent = "Submitting your advert...";

        try {
            await apiRequest("/products", {
                method: "POST",
                body: JSON.stringify({
                    name,
                    price,
                    category,
                    description,
                    location,
                    sellerPhone: phone.replace(/\D/g, ""),
                    imageData
                })
            });

            form.reset();
            imageData = "";

            if (preview) preview.innerHTML = "";

            if (message) {
                message.textContent =
                    "Your advert has been submitted! It is waiting for admin approval.";
            }
        } catch (error) {
            if (message) message.textContent = error.message;
        } finally {
            if (submitButton) submitButton.disabled = false;
        }
    });
}

// ------------------------------------------
// Account page
// ------------------------------------------

function setupAccountPage() {
    const container = document.getElementById("accountProducts");

    if (!container) return;

    container.textContent =
        "Your personal advert history will be available when customer accounts are connected.";
}

// ------------------------------------------
// Admin authentication
// ------------------------------------------

async function adminLogin() {
    const password = prompt("Enter your BLYCESS admin password:");

    if (password === null) return false;

    try {
        const data = await apiRequest("/admin/login", {
            method: "POST",
            body: JSON.stringify({ password })
        });

        sessionStorage.setItem("blycess_admin_token", data.token);

        return true;
    } catch (error) {
        alert(error.message);
        return false;
    }
}

async function getAdminToken() {
    let token = sessionStorage.getItem("blycess_admin_token");

    if (!token) {
        const loggedIn = await adminLogin();

        if (!loggedIn) return null;

        token = sessionStorage.getItem("blycess_admin_token");
    }

    return token;
}

// ------------------------------------------
// Admin API request
// ------------------------------------------

async function adminRequest(endpoint, options = {}) {
    const token = await getAdminToken();

    if (!token) {
        throw new Error("Admin login is required.");
    }

    try {
        return await apiRequest(endpoint, {
            ...options,
            headers: {
                Authorization: "Bearer " + token,
                ...(options.headers || {})
            }
        });
    } catch (error) {
        if (error.message === "Admin login required.") {
            sessionStorage.removeItem("blycess_admin_token");
        }

        throw error;
    }
}

// ------------------------------------------
// Admin dashboard
// ------------------------------------------

function setupAdminPage() {
    if (!document.getElementById("pendingProducts")) return;

    renderAdminProducts();
}

async function updateProductStatus(id, status) {
    try {
        await adminRequest("/admin/products/" + id + "/status", {
            method: "PATCH",
            body: JSON.stringify({ status })
        });

        await renderAdminProducts();
    } catch (error) {
        alert(error.message);
    }
}

async function renderAdminProducts() {
    const pendingContainer = document.getElementById("pendingProducts");
    const reviewedContainer = document.getElementById("reviewedProducts");

    if (!pendingContainer) return;

    pendingContainer.textContent = "Loading adverts...";

    try {
        const products = await adminRequest("/admin/products");

        const normalized = products.map(normalizeProduct);

        const pending = normalized.filter(p => p.status === "pending");

        const reviewed = normalized.filter(
            p => p.status === "approved" || p.status === "rejected"
        );

        const totalCount = document.getElementById("totalCount");
        const pendingCount = document.getElementById("pendingCount");
        const approvedCount = document.getElementById("approvedCount");
        const rejectedCount = document.getElementById("rejectedCount");

        if (totalCount) totalCount.textContent = normalized.length;
        if (pendingCount) pendingCount.textContent = pending.length;

        if (approvedCount) {
            approvedCount.textContent =
                normalized.filter(p => p.status === "approved").length;
        }

        if (rejectedCount) {
            rejectedCount.textContent =
                normalized.filter(p => p.status === "rejected").length;
        }

        pendingContainer.innerHTML = "";

        if (pending.length === 0) {
            pendingContainer.textContent =
                "No adverts are waiting for approval.";
        }

        pending.forEach(product => {
            const card = createProductCard(product);

            const approve = document.createElement("button");
            approve.textContent = "Approve";
            approve.className = "approve-button";
            approve.addEventListener("click", () => {
                updateProductStatus(product.id, "approved");
            });

            const reject = document.createElement("button");
            reject.textContent = "Reject";
            reject.className = "reject-button";
            reject.addEventListener("click", () => {
                updateProductStatus(product.id, "rejected");
            });

            card.append(approve, reject);
            pendingContainer.appendChild(card);
        });

        if (reviewedContainer) {
            reviewedContainer.innerHTML = "";

            if (reviewed.length === 0) {
                reviewedContainer.textContent = "No reviewed adverts yet.";
            }

            reviewed.forEach(product => {
                const card = createProductCard(product);

                const status = document.createElement("p");
                status.textContent = "Status: " + product.status;
                status.className = "product-status";

                card.appendChild(status);
                reviewedContainer.appendChild(card);
            });
        }
    } catch (error) {
        pendingContainer.textContent = error.message;
    }
}

// ------------------------------------------
// Homepage category buttons
// ------------------------------------------

function setupCategoryButtons() {
    const buttons = document.querySelectorAll(".category-button");

    buttons.forEach(button => {
        button.addEventListener("click", function () {
            const category = this.dataset.category;

            if (!category) return;

            buttons.forEach(item => item.classList.remove("active"));
            this.classList.add("active");

            filterCategory(category);
        });
    });
}

// ------------------------------------------
// Start page features
// ------------------------------------------

document.addEventListener("DOMContentLoaded", function () {
    setupProductPage();
    setupSellForm();
    setupAccountPage();
    setupAdminPage();
    setupCategoryButtons();
});
const passwordInput = document.getElementById("adminPassword");
const togglePassword = document.getElementById("togglePassword");

togglePassword.addEventListener("click", function() {
    const isHidden = passwordInput.type === "password";

    passwordInput.type = isHidden ? "text" : "password";
    togglePassword.textContent = isHidden ? "🙈" : "👁";
});
