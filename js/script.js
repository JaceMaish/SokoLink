
// ==========================================
// SOKOLINK - MAIN JAVASCRIPT
// ==========================================

// Get products from browser storage
function getProducts() {
    let products = JSON.parse(localStorage.getItem("sokolink_products")) || [];

    // Keep older products compatible
    let changed = false;

    products = products.map(product => {
        if (!product.status) {
            product.status = "approved";
            changed = true;
        }
        return product;
    });

    if (changed) {
        saveProducts(products);
    }

    return products;
}

// Save products
function saveProducts(products) {
    localStorage.setItem("sokolink_products", JSON.stringify(products));
}

// Format prices
function formatPrice(price) {
    return "KSh " + Number(price).toLocaleString("en-KE");
}

// Create a product card safely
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
        contact.removeAttribute("href");
    }

    details.append(name, price, location, category, description, contact);
    card.appendChild(details);

    return card;
}

// Display approved products
function displayProducts(products) {
    const containers = [
        document.getElementById("productList"),
        document.getElementById("productsContainer"),
        document.getElementById("featuredProducts")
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

// Marketplace and homepage
function setupProductPage() {
    const approved = getProducts().filter(
        product => product.status === "approved"
    );

    displayProducts(approved);
}

// Search products
function searchProducts() {
    const input = document.getElementById("searchInput");
    if (!input) return;

    const search = input.value.toLowerCase();

    const filtered = getProducts().filter(product =>
        product.status === "approved" &&
        (
            (product.name || "").toLowerCase().includes(search) ||
            (product.category || "").toLowerCase().includes(search) ||
            (product.location || "").toLowerCase().includes(search)
        )
    );

    displayProducts(filtered);
}

// Filter by category
function filterCategory(category) {
    const filtered = getProducts().filter(product =>
        product.status === "approved" &&
        (
            category === "All" ||
            (product.category || "").toLowerCase() === category.toLowerCase()
        )
    );

    displayProducts(filtered);
}

// Product advertisement form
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

    form.addEventListener("submit", function (event) {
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
            if (message) message.textContent =
                "Enter a valid Kenyan number, for example 254712345678.";
            return;
        }

        const products = getProducts();

        const newProduct = {
            id: Date.now().toString(),
            name,
            price: Number(price),
            category,
            description,
            location,
            phone: phone.replace(/\D/g, ""),
            image: imageData,
            status: "pending",
            date: new Date().toISOString()
        };

        products.push(newProduct);
        saveProducts(products);

        form.reset();
        imageData = "";

        if (preview) preview.innerHTML = "";

        if (message) {
            message.textContent =
                "Your advert has been submitted! It is waiting for admin approval.";
        }
    });
}

// Account page
function setupAccountPage() {
    const container = document.getElementById("accountProducts");
    if (!container) return;

    container.innerHTML = "";

    const products = getProducts();

    if (products.length === 0) {
        container.textContent = "You have not advertised any products yet.";
        return;
    }

    products.forEach(product => {
        const card = createProductCard(product);

        const status = document.createElement("p");
        status.textContent = "Status: " + product.status;
        status.className = "product-status";

        card.appendChild(status);
        container.appendChild(card);
    });
}

// Admin dashboard
function setupAdminPage() {
    if (!document.getElementById("pendingProducts")) return;

    renderAdminProducts();
}

// Change product status
function updateProductStatus(id, status) {
    const products = getProducts();

    const updated = products.map(product => {
        if (product.id === id) {
            return { ...product, status };
        }
        return product;
    });

    saveProducts(updated);
    renderAdminProducts();
}

// Render admin dashboard
function renderAdminProducts() {
    const products = getProducts();

    const pending = products.filter(p => p.status === "pending");
    const reviewed = products.filter(
        p => p.status === "approved" || p.status === "rejected"
    );

    const totalCount = document.getElementById("totalCount");
    const pendingCount = document.getElementById("pendingCount");
    const approvedCount = document.getElementById("approvedCount");
    const rejectedCount = document.getElementById("rejectedCount");

    if (totalCount) totalCount.textContent = products.length;
    if (pendingCount) pendingCount.textContent = pending.length;
    if (approvedCount) {
        approvedCount.textContent =
            products.filter(p => p.status === "approved").length;
    }
    if (rejectedCount) {
        rejectedCount.textContent =
            products.filter(p => p.status === "rejected").length;
    }

    const pendingContainer = document.getElementById("pendingProducts");
    const reviewedContainer = document.getElementById("reviewedProducts");

    if (pendingContainer) {
        pendingContainer.innerHTML = "";

        if (pending.length === 0) {
            pendingContainer.textContent = "No adverts are waiting for approval.";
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
    }

    if (reviewedContainer) {
        reviewedContainer.innerHTML = "";

        if (reviewed.length === 0) {
            reviewedContainer.textContent = "No reviewed adverts yet.";
        }

        reviewed.forEach(product => {
            const card = createProductCard(product);

            const status = document.createElement("p");
            status.textContent = "Status: " + product.status;

            card.appendChild(status);
            reviewedContainer.appendChild(card);
        });
    }
}

// Start page features
document.addEventListener("DOMContentLoaded", function () {
    setupProductPage();
    setupSellForm();
    setupAccountPage();
    setupAdminPage();
});
