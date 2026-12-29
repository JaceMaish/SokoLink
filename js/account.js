
document.addEventListener("DOMContentLoaded", () => {
    const API = "/api";
    const token = localStorage.getItem("blycess_token");

    const defaultPicture = "image/default-profile.png";

    if (!token) {
        window.location.href = "login.html";
        return;
    }

    const headers = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
    };

    async function request(url, options = {}) {
        const response = await fetch(`${API}${url}`, {
            ...options,
            headers: { ...headers, ...options.headers }
        });

        const data = await response.json();

        if (response.status === 401) {
            localStorage.removeItem("blycess_token");
            localStorage.removeItem("blycess_user");
            window.location.href = "login.html";
            throw new Error("Your session has expired. Please log in again.");
        }

        if (!response.ok) {
            throw new Error(data.message || "Something went wrong.");
        }

        return data;
    }

    function showMessage(id, message, error = false) {
        const element = document.getElementById(id);
        element.textContent = message;
        element.style.color = error ? "red" : "green";
    }

    // --------------------------------------
    // LOAD CUSTOMER PROFILE
    // --------------------------------------

    async function loadProfile() {
        const data = await request("/auth/me");
        const user = data.user || data;

        document.getElementById("displayName").textContent = user.name;
        document.getElementById("displayEmail").textContent = user.email;
        document.getElementById("displayPhone").textContent = user.phone;

        document.getElementById("displayDate").textContent =
            user.createdAt
                ? new Date(user.createdAt).toLocaleDateString()
                : "Not available";

        document.getElementById("editName").value = user.name;
        document.getElementById("editPhone").value = user.phone;

        document.getElementById("profilePicture").src =
            user.profileImage || defaultPicture;
    // Load membership information
const membershipType = user.membershipType || "standard";
const membershipStatus = user.membershipStatus || "active";

document.getElementById("membershipCard").classList.toggle(
    "premium-membership-card",
    membershipType === "premium" && membershipStatus === "active"
);

document.getElementById("membershipType").textContent =
    membershipType === "premium" ? "BLYCESS Premium" : "Standard";

document.getElementById("membershipStatus").textContent =
    membershipType === "premium"
        ? membershipStatus
        : "Active";

document.getElementById("membershipExpiry").textContent =
    user.membershipExpiresAt
        ? new Date(user.membershipExpiresAt).toLocaleDateString()
        : "Not applicable";
    }

    // --------------------------------------
    // COMPRESS PROFILE PICTURE
    // --------------------------------------

    async function compressImage(file) {
        if (!file.type.match(/^image\/(jpeg|png|webp)$/)) {
            throw new Error("Choose a JPEG, PNG or WebP image.");
        }

        if (file.size > 5 * 1024 * 1024) {
            throw new Error("Please choose an image smaller than 5 MB.");
        }

        const imageURL = URL.createObjectURL(file);

        try {
            const image = new Image();

            image.src = imageURL;

            await new Promise((resolve, reject) => {
                image.onload = resolve;
                image.onerror = () => reject(
                    new Error("Could not read this image.")
                );
            });

            const canvas = document.createElement("canvas");
            const maxDimension = 512;

            const scale = Math.min(
                1,
                maxDimension / Math.max(image.width, image.height)
            );

            canvas.width = Math.round(image.width * scale);
            canvas.height = Math.round(image.height * scale);

            const context = canvas.getContext("2d");

            context.drawImage(
                image,
                0,
                0,
                canvas.width,
                canvas.height
            );

            const compressed = canvas.toDataURL("image/jpeg", 0.8);

            const sizeInBytes = Math.ceil(
                (compressed.length - "data:image/jpeg;base64,".length) * 3 / 4
            );

            if (sizeInBytes > 1200 * 1024) {
                throw new Error("Image is too large after compression.");
            }

            return compressed;

        } finally {
            URL.revokeObjectURL(imageURL);
        }
    }

    // --------------------------------------
    // PREVIEW SELECTED PICTURE
    // --------------------------------------

    const pictureInput = document.getElementById("profilePictureInput");

    pictureInput.addEventListener("change", () => {
        const file = pictureInput.files[0];

        if (!file) return;

        const previewURL = URL.createObjectURL(file);

        document.getElementById("profilePicture").src = previewURL;
    });

    // --------------------------------------
    // UPLOAD PROFILE PICTURE
    // --------------------------------------

    document.getElementById("profilePictureForm")
        .addEventListener("submit", async event => {
            event.preventDefault();

            const file = pictureInput.files[0];

            if (!file) {
                showMessage(
                    "pictureMessage",
                    "Please choose a picture first.",
                    true
                );
                return;
            }

            const submitButton = event.currentTarget.querySelector(
                'button[type="submit"]'
            );

            submitButton.disabled = true;
            submitButton.textContent = "Uploading...";

            try {
                const imageData = await compressImage(file);

                const data = await request("/auth/profile-picture", {
                    method: "PUT",
                    body: JSON.stringify({ imageData })
                });

                showMessage("pictureMessage", data.message);

                pictureInput.value = "";

                await loadProfile();

            } catch (error) {
                showMessage("pictureMessage", error.message, true);
            } finally {
                submitButton.disabled = false;
                submitButton.textContent = "Save Profile Picture";
            }
        });

    // --------------------------------------
    // REMOVE PROFILE PICTURE
    // --------------------------------------

    document.getElementById("removeProfilePicture")
        .addEventListener("click", async () => {
            if (!confirm("Are you sure you want to remove your profile picture?")) {
                return;
            }

            try {
                const data = await request("/auth/profile-picture", {
                    method: "DELETE"
                });

                document.getElementById("profilePicture").src = defaultPicture;
                pictureInput.value = "";

                showMessage("pictureMessage", data.message);

            } catch (error) {
                showMessage("pictureMessage", error.message, true);
            }
        });

    // --------------------------------------
    // UPDATE CUSTOMER DETAILS
    // --------------------------------------

    document.getElementById("profileForm")
        .addEventListener("submit", async event => {
            event.preventDefault();

            try {
                await request("/auth/profile", {
                    method: "PUT",
                    body: JSON.stringify({
                        name: document.getElementById("editName").value.trim(),
                        phone: document.getElementById("editPhone").value.trim()
                    })
                });

                showMessage("profileMessage", "Profile updated successfully.");

                await loadProfile();

            } catch (error) {
                showMessage("profileMessage", error.message, true);
            }
        });

    // --------------------------------------
    // CHANGE PASSWORD
    // --------------------------------------

    document.getElementById("passwordForm")
        .addEventListener("submit", async event => {
            event.preventDefault();

            const currentPassword =
                document.getElementById("currentPassword").value;

            const newPassword =
                document.getElementById("newPassword").value;

            if (newPassword.length < 8) {
                showMessage(
                    "passwordMessage",
                    "New password must be at least 8 characters.",
                    true
                );
                return;
            }

            try {
                const data = await request("/auth/change-password", {
                    method: "POST",
                    body: JSON.stringify({
                        currentPassword,
                        newPassword
                    })
                });

                showMessage("passwordMessage", data.message);

                document.getElementById("passwordForm").reset();

            } catch (error) {
                showMessage("passwordMessage", error.message, true);
            }
        });

    // --------------------------------------
    // LOAD ACCOUNT
    // --------------------------------------
// --------------------------------------
// LOAD CUSTOMER ADVERTISEMENTS
// --------------------------------------

async function loadMyProducts() {
    const container = document.getElementById("accountProducts");
    const message = document.getElementById("productsMessage");

    container.textContent = "Loading your advertisements...";
    message.textContent = "";

    try {
        const products = await request("/auth/my-products");

        container.innerHTML = "";

        if (products.length === 0) {
            container.textContent =
                "You have not submitted any advertisements yet.";
            return;
        }

        products.forEach(product => {
            const card = document.createElement("div");
            card.className = "product-card";

            const image = document.createElement("img");
            image.src = product.image_data;
            image.alt = product.name;
            image.className = "product-image";

            const details = document.createElement("div");
            details.className = "product-details";

            const name = document.createElement("h3");
            name.textContent = product.name;

            const price = document.createElement("p");
            price.className = "product-price";
            price.textContent =
                "KSh " + Number(product.price).toLocaleString("en-KE");

            const category = document.createElement("p");
            category.textContent = "Category: " + product.category;

            const location = document.createElement("p");
            location.textContent =
                "Location: " + (product.location || "Not specified");

            const statusInfo = {
                pending: {
                    label: "Pending Review",
                    explanation: "Your advert is waiting for admin review."
                },
                approved: {
                    label: "Approved",
                    explanation: "Your advert is approved and visible on the marketplace."
                },
                rejected: {
                    label: "Not Approved",
                    explanation: "Your advert was not approved. Please review it before submitting another."
                }
            };

            const currentStatus = String(product.status || "pending").toLowerCase();
            const statusData = statusInfo[currentStatus] || statusInfo.pending;

            const statusBox = document.createElement("div");
            statusBox.className = "product-status-box";

            const statusBadge = document.createElement("span");
            statusBadge.className = "product-status product-status-" +
                (statusInfo[currentStatus] ? currentStatus : "pending");
            statusBadge.textContent = statusData.label;

            const statusExplanation = document.createElement("p");
            statusExplanation.className = "product-status-explanation";
            statusExplanation.textContent = statusData.explanation;

            statusBox.append(statusBadge, statusExplanation);
            details.append(name, price, category, location, statusBox);
            card.append(image, details);

            container.appendChild(card);
        });

    } catch (error) {
        message.textContent = error.message;
    }
}
// --------------------------------------
// LOAD CUSTOMER WISHLIST
// --------------------------------------

async function loadWishlist() {
    const container = document.getElementById("wishlistProducts");
    const message = document.getElementById("wishlistMessage");

    if (!container || !message) return;

    container.textContent = "Loading your wishlist...";
    message.textContent = "";

    try {
        const products = await request("/auth/wishlist");

        container.innerHTML = "";

        if (products.length === 0) {
            container.textContent = "You have not saved any products yet.";
            return;
        }

        products.forEach(product => {
            const card = document.createElement("div");
            card.className = "product-card";

            if (product.image_data) {
                const image = document.createElement("img");
                image.src = product.image_data;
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
            price.textContent =
                "KSh " + Number(product.price).toLocaleString("en-KE");

            const category = document.createElement("p");
            category.textContent = "Category: " + (product.category || "Other");

            const location = document.createElement("p");
            location.textContent =
                "Location: " + (product.location || "Not specified");

            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "wishlist-button is-saved";
            removeButton.textContent = "♥ Remove from Wishlist";

            removeButton.addEventListener("click", async () => {
                removeButton.disabled = true;

                try {
                    await request(
                        "/auth/wishlist/" + encodeURIComponent(product.id),
                        { method: "DELETE" }
                    );

                    card.remove();

                    if (!container.querySelector(".product-card")) {
                        container.textContent =
                            "You have not saved any products yet.";
                    }

                    message.textContent = "Product removed from your wishlist.";
                    message.style.color = "green";
                } catch (error) {
                    message.textContent = error.message;
                    message.style.color = "red";
                    removeButton.disabled = false;
                }
            });

            details.append(name, price, category, location, removeButton);
            card.appendChild(details);
            container.appendChild(card);
        });

    } catch (error) {
        message.textContent = error.message;
    }
}

    loadProfile().catch(error => {
        showMessage("profileMessage", error.message, true);
    });

    loadMyProducts();
    loadWishlist();
});
