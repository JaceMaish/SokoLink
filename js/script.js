
// ==========================================
// BLYCESS - MAIN JAVASCRIPT
// Node.js + MariaDB backend
// Automatic product image compression
// ==========================================

const API_BASE = "/api";

const MAX_ORIGINAL_IMAGE = 25 * 1024 * 1024;
const TARGET_IMAGE_SIZE = 3 * 1024 * 1024;

let allProducts = [];
let activeCategory = "All";
let savedProductIds = new Set();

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
        isFeatured: Number(product.is_featured || 0) === 1,
        featuredUntil: product.featured_until || null,
        date: product.created_at,
        reviewCount: Number(product.review_count || 0),
        averageRating: Number(product.average_rating || 0),
        // Advertiser details for admin dashboard
        customerName: product.customer_name || "Unknown customer",
        customerEmail: product.customer_email || "Not available",
        customerPhone: product.customer_phone || "Not available",

        // Public seller profile information
        sellerId: product.seller_id || null,
        sellerName: product.seller_name || "Unknown seller",
        sellerProfileImage: product.seller_profile_image || "",
        sellerMembership: product.seller_membership || "standard"
    };
}

// ------------------------------------------
// API request helper
// ------------------------------------------

async function apiRequest(endpoint, options = {}) {
    let response;

    try {
        response = await fetch(API_BASE + endpoint, {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...(options.headers || {})
            }
        });
    } catch (error) {
        throw new Error(
            "Cannot connect to BLYCESS server. Check your connection and try again."
        );
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

// ------------------------------------------
// Automatic image compression
// ------------------------------------------

function compressProductImage(file) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        const objectURL = URL.createObjectURL(file);

        image.onload = async function () {
            try {
                let width = image.naturalWidth;
                let height = image.naturalHeight;

                const MAX_DIMENSION = 2000;

                if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
                    const scale = Math.min(
                        MAX_DIMENSION / width,
                        MAX_DIMENSION / height
                    );

                    width = Math.round(width * scale);
                    height = Math.round(height * scale);
                }

                const canvas = document.createElement("canvas");
                const context = canvas.getContext("2d");

                if (!context) {
                    throw new Error("Image compression is unavailable.");
                }

                let blob = null;

                for (let attempt = 0; attempt < 12; attempt++) {
                    canvas.width = width;
                    canvas.height = height;

                    context.fillStyle = "#ffffff";
                    context.fillRect(0, 0, width, height);

                    context.drawImage(image, 0, 0, width, height);

                    const quality = Math.max(
                        0.35,
                        0.85 - attempt * 0.05
                    );

                    blob = await new Promise(resolveBlob => {
                        canvas.toBlob(
                            resolveBlob,
                            "image/jpeg",
                            quality
                        );
                    });

                    if (!blob) {
                        throw new Error("Could not compress this image.");
                    }

                    if (blob.size <= TARGET_IMAGE_SIZE) {
                        break;
                    }

                    width = Math.round(width * 0.85);
                    height = Math.round(height * 0.85);
                }

                if (!blob || blob.size > TARGET_IMAGE_SIZE) {
                    throw new Error(
                        "This image could not be compressed below 3 MB. Please choose another image."
                    );
                }

                const reader = new FileReader();

                reader.onload = function () {
                    resolve({
                        data: reader.result,
                        size: blob.size
                    });
                };

                reader.onerror = function () {
                    reject(new Error("Could not read the compressed image."));
                };

                reader.readAsDataURL(blob);

            } catch (error) {
                reject(error);
            } finally {
                URL.revokeObjectURL(objectURL);
            }
        };

        image.onerror = function () {
            URL.revokeObjectURL(objectURL);
            reject(new Error("Could not open this image."));
        };

        image.src = objectURL;
    });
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


// ------------------------------------------
// Product reviews
// ------------------------------------------

function createProductReviewsSection(product) {
    const section = document.createElement("section");
    section.className = "product-reviews";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "reviews-toggle";
    toggle.textContent = "Read reviews / Write a review";

    const panel = document.createElement("div");
    panel.className = "reviews-panel";
    panel.hidden = true;

    let loaded = false;

    toggle.addEventListener("click", async () => {
        panel.hidden = !panel.hidden;

        if (panel.hidden || loaded) return;

        panel.textContent = "Loading reviews...";

        try {
            const data = await apiRequest(
                "/products/" + encodeURIComponent(product.id) + "/reviews"
            );

            panel.replaceChildren();

            const summary = document.createElement("p");
            summary.className = "reviews-summary";
            summary.textContent = Number(data.summary?.review_count || 0) +
                " reviews · " +
                Number(data.summary?.average_rating || 0).toFixed(1) +
                " / 5";

            panel.appendChild(summary);

            const reviews = Array.isArray(data.reviews) ? data.reviews : [];

            if (!reviews.length) {
                const empty = document.createElement("p");
                empty.textContent = "No reviews yet. Be the first to review this product.";
                panel.appendChild(empty);
            }

            reviews.forEach(review => {
                const item = document.createElement("article");
                item.className = "review-item";

                const heading = document.createElement("strong");
                heading.textContent = review.reviewer_name || "Customer";

                const stars = document.createElement("span");
                stars.className = "review-stars";
                stars.textContent = " " +
                    "★".repeat(Number(review.rating)) +
                    "☆".repeat(5 - Number(review.rating));

                const date = document.createElement("small");
                const parsedDate = new Date(review.created_at);
                date.textContent = Number.isNaN(parsedDate.getTime())
                    ? ""
                    : parsedDate.toLocaleDateString();

                const comment = document.createElement("p");
                comment.textContent = review.comment || "No written comment.";

                item.append(heading, stars, date, comment);
                panel.appendChild(item);
            });

            const formTitle = document.createElement("h4");
            formTitle.textContent = "Write a review";
            panel.appendChild(formTitle);

            if (!localStorage.getItem("blycess_token")) {
                const loginMessage = document.createElement("p");
                loginMessage.textContent = "Please log in to submit a review.";

                const loginLink = document.createElement("a");
                loginLink.href = "login.html";
                loginLink.textContent = "Log in";

                panel.append(loginMessage, loginLink);
            } else {
                const form = document.createElement("form");
                form.className = "review-form";

                const ratingLabel = document.createElement("label");
                ratingLabel.textContent = "Your rating";

                const rating = document.createElement("select");
                rating.required = true;
                rating.name = "rating";

                const placeholder = document.createElement("option");
                placeholder.value = "";
                placeholder.textContent = "Choose a rating";
                placeholder.disabled = true;
                placeholder.selected = true;
                rating.appendChild(placeholder);

                for (let value = 5; value >= 1; value--) {
                    const option = document.createElement("option");
                    option.value = String(value);
                    option.textContent = value + " star" + (value === 1 ? "" : "s");
                    rating.appendChild(option);
                }

                ratingLabel.appendChild(rating);

                const commentLabel = document.createElement("label");
                commentLabel.textContent = "Your comment (optional)";

                const comment = document.createElement("textarea");
                comment.name = "comment";
                comment.maxLength = 2000;
                comment.placeholder = "Share your experience with this product...";
                commentLabel.appendChild(comment);

                const submit = document.createElement("button");
                submit.type = "submit";
                submit.textContent = "Submit review";

                const message = document.createElement("p");
                message.className = "review-message";

                form.append(ratingLabel, commentLabel, submit, message);

                form.addEventListener("submit", async event => {
                    event.preventDefault();

                    submit.disabled = true;
                    message.textContent = "Submitting review...";

                    try {
                        await apiRequest(
                            "/products/" + encodeURIComponent(product.id) + "/reviews",
                            {
                                method: "POST",
                                headers: {
                                    Authorization: "Bearer " +
                                        localStorage.getItem("blycess_token")
                                },
                                body: JSON.stringify({
                                    rating: Number(rating.value),
                                    comment: comment.value.trim()
                                })
                            }
                        );

                        message.textContent = "Your review was submitted successfully.";
                        loaded = false;
                        toggle.click();
                        toggle.click();
                    } catch (error) {
                        message.textContent = error.message ||
                            "Could not submit your review.";
                    } finally {
                        submit.disabled = false;
                    }
                });

                panel.appendChild(form);
            }

            loaded = true;
        } catch (error) {
            panel.textContent = error.message || "Could not load reviews.";
        }
    });

    section.append(toggle, panel);
    return section;
}

function createProductCard(product) {
    const card = document.createElement("div");
    card.className = "product-card";

    if (product.isFeatured) {
        const featuredBadge = document.createElement("span");
        featuredBadge.className = "featured-product-badge";
        featuredBadge.textContent = "★ FEATURED";
        card.appendChild(featuredBadge);
    }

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

    // Product rating summary
    const ratingSection = document.createElement("div");
    ratingSection.className = "product-rating";

    const ratingStars = document.createElement("span");
    ratingStars.className = "product-rating-stars";

    const average = Number(product.averageRating || 0);
    ratingStars.textContent = "★".repeat(Math.round(average)) +
        "☆".repeat(5 - Math.round(average));

    const ratingText = document.createElement("span");
    ratingText.className = "product-rating-text";
    ratingText.textContent = product.reviewCount
        ? average.toFixed(1) + " / 5 (" + product.reviewCount + " reviews)"
        : "No reviews yet";

    ratingSection.append(ratingStars, ratingText);

    const location = document.createElement("p");
    location.textContent = "Location: " +
        (product.location || "Not specified");

    const category = document.createElement("p");
    category.textContent = "Category: " +
        (product.category || "Other");

    const description = document.createElement("p");
    description.textContent = product.description || "";

    // Public seller information
    const sellerSection = document.createElement("div");
    sellerSection.className = "product-seller";

    const sellerLink = document.createElement("a");
    sellerLink.className = "product-seller-link";
    sellerLink.href = product.sellerId
        ? "seller-profile.html?id=" + encodeURIComponent(product.sellerId)
        : "#";
    sellerLink.setAttribute("aria-label", "View seller profile");

    const sellerImage = document.createElement("img");
    sellerImage.className = "product-seller-image";
    sellerImage.src = product.sellerProfileImage ||
        "image/default-profile.png";
    sellerImage.alt = "";

    const sellerName = document.createElement("span");
    sellerName.className = "product-seller-name";
    sellerName.textContent = product.sellerName || "Unknown seller";

    sellerLink.append(sellerImage, sellerName);

    sellerSection.appendChild(sellerLink);

    if (product.sellerMembership === "premium") {
        const premiumBadge = document.createElement("span");
        premiumBadge.className = "seller-premium-badge";
        premiumBadge.textContent = "♛ Premium";
        sellerSection.appendChild(premiumBadge);
    }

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
                "Hello, I am interested in " +
                (product.name || "your product")
            );
    } else {
        contact.textContent = "Seller contact unavailable";
    }

    const wishlistButton = document.createElement("button");
    wishlistButton.type = "button";
    wishlistButton.className = "wishlist-button";

    function updateWishlistButton() {
        const isSaved = savedProductIds.has(Number(product.id));
        wishlistButton.textContent = isSaved
            ? "♥ Saved to Wishlist"
            : "♡ Save to Wishlist";
        wishlistButton.classList.toggle("is-saved", isSaved);
        wishlistButton.setAttribute("aria-pressed", String(isSaved));
    }

    updateWishlistButton();

    wishlistButton.addEventListener("click", async () => {
        const token = localStorage.getItem("blycess_token");

        if (!token) {
            window.location.href = "login.html";
            return;
        }

        const productId = Number(product.id);
        const isSaved = savedProductIds.has(productId);

        wishlistButton.disabled = true;

        try {
            await apiRequest(
                "/auth/wishlist/" + encodeURIComponent(productId),
                {
                    method: isSaved ? "DELETE" : "POST",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (isSaved) {
                savedProductIds.delete(productId);
            } else {
                savedProductIds.add(productId);
            }

            updateWishlistButton();
        } catch (error) {
            alert(error.message || "Could not update your wishlist.");
        } finally {
            wishlistButton.disabled = false;
        }
    });

    const reviewsSection = createProductReviewsSection(product);

    details.append(
        name,
        price,
        ratingSection,
        reviewsSection,
        location,
        category,
        description,
        sellerSection,
        wishlistButton,
        contact
    );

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
            container.textContent =
                "No approved products available yet.";
            return;
        }

        products.forEach(product => {
            container.appendChild(createProductCard(product));
        });
    });
}

// ------------------------------------------
// Load approved products
// ------------------------------------------

async function loadWishlistIds() {
    const token = localStorage.getItem("blycess_token");

    savedProductIds.clear();

    if (!token) return;

    try {
        const products = await apiRequest("/auth/wishlist", {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        products.forEach(product => {
            savedProductIds.add(Number(product.id));
        });
    } catch (error) {
        console.error("Could not load wishlist:", error);
    }
}

async function loadProducts() {
    try {
        await loadWishlistIds();

        const data = await apiRequest("/products");

        allProducts = data.map(normalizeProduct);

        const featuredContainer = document.getElementById("featuredProducts");
        const featuredSection = document.getElementById("featuredAdsSection");

        if (featuredContainer && featuredSection) {
            const featuredProducts = allProducts.filter(product => product.isFeatured);

            featuredContainer.replaceChildren();

            featuredProducts.forEach(product => {
                featuredContainer.appendChild(createProductCard(product));
            });

            featuredSection.hidden = featuredProducts.length === 0;
        }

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
            container.textContent =
                "Could not load products. Please refresh.";
        });
    }
}

function setupProductPage() {
    loadProducts();

    const filterInputs = [
        "searchInput",
        "locationFilter",
        "minPriceFilter",
        "maxPriceFilter"
    ];

    filterInputs.forEach(id => {
        const input = document.getElementById(id);

        if (input) {
            input.addEventListener("input", applyProductFilters);
        }
    });
}

// ------------------------------------------
// Search and advanced product filters
// ------------------------------------------

function applyProductFilters() {
    const searchInput = document.getElementById("searchInput");
    const locationInput = document.getElementById("locationFilter");
    const minPriceInput = document.getElementById("minPriceFilter");
    const maxPriceInput = document.getElementById("maxPriceFilter");

    const search = searchInput
        ? searchInput.value.toLowerCase().trim()
        : "";

    const locationSearch = locationInput
        ? locationInput.value.toLowerCase().trim()
        : "";

    const minPrice = minPriceInput && minPriceInput.value !== ""
        ? Number(minPriceInput.value)
        : null;

    const maxPrice = maxPriceInput && maxPriceInput.value !== ""
        ? Number(maxPriceInput.value)
        : null;

    const filtered = allProducts.filter(product => {
        const productName = (product.name || "").toLowerCase();
        const productCategory = (product.category || "").toLowerCase();
        const productLocation = (product.location || "").toLowerCase();
        const productPrice = Number(product.price);

        const matchesSearch =
            productName.includes(search) ||
            productCategory.includes(search) ||
            productLocation.includes(search);

        const matchesCategory =
            activeCategory === "All" ||
            activeCategory === "All Items" ||
            productCategory === activeCategory.toLowerCase();

        const matchesLocation =
            productLocation.includes(locationSearch);

        const matchesMinPrice =
            minPrice === null ||
            (Number.isFinite(productPrice) && productPrice >= minPrice);

        const matchesMaxPrice =
            maxPrice === null ||
            (Number.isFinite(productPrice) && productPrice <= maxPrice);

        return matchesSearch &&
            matchesCategory &&
            matchesLocation &&
            matchesMinPrice &&
            matchesMaxPrice;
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

function clearProductFilters() {
    const filterIds = [
        "searchInput",
        "locationFilter",
        "minPriceFilter",
        "maxPriceFilter"
    ];

    filterIds.forEach(id => {
        const input = document.getElementById(id);
        if (input) input.value = "";
    });

    activeCategory = "All";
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
        imageInput.addEventListener("change", async function () {
            const file = this.files[0];

            imageData = "";
            preview.innerHTML = "";

            if (!file) return;

            if (!file.type.startsWith("image/")) {
                if (message) {
                    message.textContent = "Please select an image file.";
                }

                this.value = "";
                return;
            }

            if (file.size > MAX_ORIGINAL_IMAGE) {
                if (message) {
                    message.textContent =
                        "Your original image must be 25 MB or smaller.";
                }

                this.value = "";
                return;
            }

            if (message) {
                message.textContent = "Compressing your image...";
            }

            imageInput.disabled = true;

            try {
                const result = await compressProductImage(file);

                imageData = result.data;

                const img = document.createElement("img");
                img.src = imageData;
                img.alt = "Product preview";
                img.style.maxWidth = "200px";
                img.style.height = "auto";

                preview.appendChild(img);

                if (message) {
                    message.textContent =
                        "Image ready! Compressed to " +
                        (result.size / (1024 * 1024)).toFixed(2) +
                        " MB.";
                }

            } catch (error) {
                imageData = "";

                if (message) {
                    message.textContent = error.message;
                }

                this.value = "";

            } finally {
                imageInput.disabled = false;
            }
        });
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();

        const name =
            document.getElementById("productName")?.value.trim();

        const price =
            document.getElementById("productPrice")?.value;

        const category =
            document.getElementById("productCategory")?.value;

        const description =
            document.getElementById("productDescription")?.value.trim();

        const location =
            document.getElementById("productLocation")?.value.trim();

        const phone =
            document.getElementById("sellerPhone")?.value.trim();

        if (
            !name ||
            !price ||
            !category ||
            !description ||
            !location ||
            !phone
        ) {
            if (message) {
                message.textContent =
                    "Please complete all required fields.";
            }
            return;
        }

        if (!Number.isFinite(Number(price)) || Number(price) <= 0) {
            if (message) {
                message.textContent = "Enter a valid product price.";
            }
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
            if (message) {
                message.textContent =
                    "Please select an image and wait for compression to finish.";
            }
            return;
        }

        const submitButton = form.querySelector('[type="submit"]');

        if (submitButton) submitButton.disabled = true;

        if (message) {
            message.textContent = "Submitting your advert...";
        }

        try {
            const token = localStorage.getItem("blycess_token");

if (!token) {
    throw new Error("Please log in before submitting an advert.");
}

await apiRequest("/products", {
    method: "POST",
    headers: {
        Authorization: `Bearer ${token}`
    },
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
            console.error("Product submission error:", error);

            if (message) {
                message.textContent = error.message;
            }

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
    renderAdminCustomers();

}

async function renderAdminCustomers() {
    const container = document.getElementById("registeredCustomers");
    const count = document.getElementById("customerCount");

    if (!container) return;

    container.textContent = "Loading registered customers...";

    try {
        const customers = await adminRequest("/admin/customers");

        if (count) {
            count.textContent = customers.length;
        }

        container.innerHTML = "";

        if (customers.length === 0) {
            container.textContent = "No registered customers yet.";
            return;
        }

        customers.forEach(customer => {
            const card = document.createElement("div");
            card.className = "product-card";

            if (
                customer.membership_type === "premium" &&
                customer.membership_status === "active"
            ) {
                card.classList.add("premium-membership-card");
            }

            const name = document.createElement("h3");
            name.textContent = customer.full_name;

            const email = document.createElement("p");
            email.textContent = "Email: " + customer.email;

            const phone = document.createElement("p");
            phone.textContent = "Phone: " + customer.phone;

            const date = document.createElement("p");
            date.textContent =
                "Registered: " +
                new Date(customer.created_at).toLocaleDateString();
         const membership = document.createElement("p");
membership.textContent =
    "Membership: " +
    (customer.membership_type === "premium"
        ? "BLYCESS Premium"
        : "Standard");

const status = document.createElement("p");
status.textContent =
    "Membership status: " +
    (customer.membership_status || "active");

const expiry = document.createElement("p");
expiry.textContent =
    "Expiry date: " +
    (customer.membership_expires_at
        ? new Date(customer.membership_expires_at).toLocaleDateString()
        : "Not applicable");

const controls = document.createElement("div");
            controls.className = "membership-controls";

            const plan = document.createElement("select");
            plan.innerHTML = `
                <option value="monthly">Premium Monthly</option>
                <option value="yearly">Premium Yearly</option>
            `;

            const verificationLabel = document.createElement("label");
            const verification = document.createElement("input");
            verification.type = "checkbox";
            verificationLabel.className = "membership-verification";
            verificationLabel.append(verification, document.createTextNode(" Payment independently verified"));

            const activate = document.createElement("button");
            activate.type = "button";
            activate.className = "membership-activate";
            activate.textContent = "Activate Premium";

            activate.addEventListener("click", async () => {
                if (!verification.checked) {
                    alert("Confirm payment verification before activation.");
                    return;
                }

                if (!confirm("Activate Premium for " + customer.full_name + "?")) return;

                try {
                    const result = await adminRequest("/admin/customers/" + customer.id + "/membership", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            membershipType: "premium",
                            plan: plan.value,
                            paymentVerified: true
                        })
                    });

                    alert(result.message);
                    await renderAdminCustomers();
                } catch (error) {
                    alert(error.message);
                }
            });

            const revoke = document.createElement("button");
            revoke.type = "button";
            revoke.className = "membership-revoke membership-standard";
            revoke.textContent = "Return to Standard";

            revoke.addEventListener("click", async () => {
                if (!confirm("Return " + customer.full_name + " to Standard membership?")) return;

                try {
                    const result = await adminRequest("/admin/customers/" + customer.id + "/membership", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ membershipType: "standard" })
                    });

                    alert(result.message);
                    await renderAdminCustomers();
                } catch (error) {
                    alert(error.message);
                }
            });

            controls.append(plan, verificationLabel, activate, revoke);
            const customerInfo = document.createElement("div");
            customerInfo.className = "customer-info";

            const membershipDetails = document.createElement("div");
            membershipDetails.className = "membership-details";

            membershipDetails.append(membership, status, expiry);

            const accountStatus = document.createElement("p");
            const deactivated = customer.account_status === "deactivated";
            accountStatus.textContent = "Account status: " +
                (deactivated ? "Deactivated" : "Active");
            membershipDetails.appendChild(accountStatus);

            const accountToggle = document.createElement("button");
            accountToggle.type = "button";
            accountToggle.className = deactivated
                ? "membership-activate account-reactivate"
                : "membership-revoke account-deactivate";
            accountToggle.textContent = deactivated
                ? "Reactivate Account"
                : "Deactivate Account";

            accountToggle.addEventListener("click", async () => {
                const nextStatus = deactivated ? "active" : "deactivated";
                const action = deactivated ? "reactivate" : "deactivate";

                if (!confirm("Are you sure you want to " + action +
                    " " + customer.full_name + "s account?")) return;

                try {
                    const result = await adminRequest(
                        "/admin/customers/" + customer.id + "/status",
                        {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ status: nextStatus })
                        }
                    );
                    alert(result.message);
                    await renderAdminCustomers();
                } catch (error) {
                    alert(error.message);
                }
            });

            controls.className = "membership-controls";
            controls.appendChild(accountToggle);

            customerInfo.append(name, email, phone, date);

            card.append(
                customerInfo,
                membershipDetails,
                controls
            );
container.appendChild(card);
        });

    } catch (error) {
        container.textContent = error.message;
    }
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

async function updateFeaturedStatus(id, isFeatured, featuredUntil = null) {
    try {
        const result = await adminRequest("/admin/products/" + id + "/featured", {
            method: "PATCH",
            body: JSON.stringify({ isFeatured, featuredUntil })
        });

        alert(result.message);
        await renderAdminProducts();
    } catch (error) {
        alert(error.message);
    }
}

async function deleteAdminProduct(id, title) {
    if (!confirm("Permanently delete the advert " + title + "? This cannot be undone.")) return;

    try {
        const result = await adminRequest("/admin/products/" + id, {
            method: "DELETE"
        });
        alert(result.message);
        await renderAdminProducts();
    } catch (error) {
        alert(error.message);
    }
}

async function renderAdminProducts() {
    const pendingContainer =
        document.getElementById("pendingProducts");

    const reviewedContainer =
        document.getElementById("reviewedProducts");

    if (!pendingContainer) return;

    pendingContainer.textContent = "Loading adverts...";

    try {
        const products = await adminRequest("/admin/products");

        const normalized = products.map(normalizeProduct);

        const pending = normalized.filter(
            product => product.status === "pending"
        );

        const reviewed = normalized.filter(
            product =>
                product.status === "approved" ||
                product.status === "rejected"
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
            const owner = document.createElement("div");
owner.className = "product-details";

const ownerHeading = document.createElement("h4");
ownerHeading.textContent = "Advertiser Details";

const ownerName = document.createElement("p");
ownerName.textContent = "Name: " + product.customerName;

const ownerEmail = document.createElement("p");
ownerEmail.textContent = "Email: " + product.customerEmail;

const ownerPhone = document.createElement("p");
ownerPhone.textContent = "Phone: " + product.customerPhone;

owner.append(ownerHeading, ownerName, ownerEmail, ownerPhone);
card.appendChild(owner);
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

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "membership-revoke";
            deleteButton.textContent = "Delete Advert";
            deleteButton.addEventListener("click", () => {
                deleteAdminProduct(product.id, product.title || "this advert");
            });
            const actions = document.createElement("div");
            actions.className = "admin-product-actions";
            actions.append(approve, reject, deleteButton);
            card.appendChild(actions);
            pendingContainer.appendChild(card);
        });

        if (reviewedContainer) {
            reviewedContainer.innerHTML = "";

            if (reviewed.length === 0) {
                reviewedContainer.textContent = "No reviewed adverts yet.";
            }

            reviewed.forEach(product => {
                const card = createProductCard(product);
                const owner = document.createElement("div");
owner.className = "product-details";

const ownerHeading = document.createElement("h4");
ownerHeading.textContent = "Advertiser Details";

const ownerName = document.createElement("p");
ownerName.textContent = "Name: " + product.customerName;

const ownerEmail = document.createElement("p");
ownerEmail.textContent = "Email: " + product.customerEmail;

const ownerPhone = document.createElement("p");
ownerPhone.textContent = "Phone: " + product.customerPhone;

owner.append(ownerHeading, ownerName, ownerEmail, ownerPhone);
card.appendChild(owner);
                const status = document.createElement("p");
                status.textContent = "Status: " + product.status;
                status.className = "product-status";

                card.appendChild(status);

                if (product.status === "approved") {
                    const featuredInfo = document.createElement("p");
                    featuredInfo.className = "product-status";
                    featuredInfo.textContent = product.isFeatured
                        ? "Featured: Yes" + (product.featuredUntil ? " · Until " + new Date(product.featuredUntil).toLocaleDateString() : "")
                        : "Featured: No";
                    card.appendChild(featuredInfo);

                    const featureControls = document.createElement("div");
                    featureControls.className = "featured-ad-controls";

                    if (product.isFeatured) {
                        const removeFeatured = document.createElement("button");
                        removeFeatured.type = "button";
                        removeFeatured.className = "featured-remove-button";
                        removeFeatured.textContent = "Remove Featured";
                        removeFeatured.addEventListener("click", () => {
                            updateFeaturedStatus(product.id, false);
                        });
                        featureControls.appendChild(removeFeatured);
                    } else {
                        const expiryInput = document.createElement("input");
                        expiryInput.type = "date";
                        expiryInput.className = "featured-expiry-input";
                        expiryInput.min = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
                        expiryInput.setAttribute("aria-label", "Featured advert expiry date");

                        const featureButton = document.createElement("button");
                        featureButton.type = "button";
                        featureButton.className = "featured-add-button";
                        featureButton.textContent = "Feature Advert";
                        featureButton.addEventListener("click", () => {
                            if (!expiryInput.value) {
                                alert("Choose an expiry date first.");
                                expiryInput.focus();
                                return;
                            }

                            updateFeaturedStatus(
                                product.id,
                                true,
                                new Date(expiryInput.value + "T23:59:59").toISOString()
                            );
                        });

                        featureControls.append(expiryInput, featureButton);
                    }

                    card.appendChild(featureControls);
                }

                const deleteButton = document.createElement("button");
                deleteButton.type = "button";
                deleteButton.className = "membership-revoke";
                deleteButton.textContent = "Delete Advert";
                deleteButton.addEventListener("click", () => {
                    deleteAdminProduct(product.id, product.title || "this advert");
                });
                const actions = document.createElement("div");
                actions.className = "admin-product-actions";
                actions.appendChild(deleteButton);
                card.appendChild(actions);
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
// Admin password visibility
// ------------------------------------------

function setupPasswordToggle() {
    const passwordInput = document.getElementById("adminPassword");
    const togglePassword = document.getElementById("togglePassword");

    if (!passwordInput || !togglePassword) return;

    togglePassword.addEventListener("click", function () {
        const isHidden = passwordInput.type === "password";

        passwordInput.type = isHidden ? "text" : "password";

        togglePassword.textContent = isHidden ? "🙈" : "👁";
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
    setupPasswordToggle();
});
