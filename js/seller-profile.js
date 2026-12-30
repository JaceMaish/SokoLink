// ==========================================
// BLYCESS - PUBLIC SELLER PROFILE
// ==========================================

document.addEventListener("DOMContentLoaded", loadSellerProfile);

async function loadSellerProfile() {
    const profileContainer = document.getElementById("sellerProfile");
    const productsContainer = document.getElementById("sellerProducts");

    const sellerId = new URLSearchParams(window.location.search).get("id");

    if (!sellerId || !/^[1-9][0-9]*$/.test(sellerId)) {
        profileContainer.textContent = "Invalid seller profile link.";
        productsContainer.textContent = "";
        return;
    }

    try {
        await loadWishlistIds();

        const data = await apiRequest(
            "/sellers/" + encodeURIComponent(sellerId)
        );

        const seller = data.seller;
        const products = Array.isArray(data.products) ? data.products : [];

        renderSellerInformation(seller, products);

        productsContainer.replaceChildren();

        if (products.length === 0) {
            productsContainer.textContent =
                "This seller has no approved advertisements yet.";
            return;
        }

        products.forEach(product => {
            const sellerProduct = normalizeProduct({
                ...product,
                seller_id: seller.id,
                seller_name: seller.name,
                seller_profile_image: seller.profileImage,
                seller_membership: seller.membershipType
            });

            productsContainer.appendChild(
                createProductCard(sellerProduct)
            );
        });

    } catch (error) {
        console.error("Seller profile error:", error);

        profileContainer.textContent =
            error.message || "Could not load this seller profile.";

        productsContainer.textContent =
            "Seller advertisements could not be loaded.";
    }
}

function renderSellerInformation(seller, products) {
    const container = document.getElementById("sellerProfile");
    container.replaceChildren();

    const image = document.createElement("img");
    image.className = "seller-profile-image";
    image.src = seller.profileImage || "image/default-profile.png";
    image.alt = "Seller profile picture";

    const information = document.createElement("div");
    information.className = "seller-profile-information";

    const name = document.createElement("h1");
    name.textContent = seller.name || "BLYCESS Seller";

    const membership = document.createElement("span");
    membership.className = "seller-profile-membership";

    if (seller.membershipType === "premium") {
        membership.textContent = "♛ BLYCESS Premium";
        membership.classList.add("is-premium");
    } else {
        membership.textContent = "Standard Seller";
    }

    const location = document.createElement("p");
    const sellerLocation = products.find(product => product.location);

    location.textContent = "Location: " +
        (sellerLocation ? sellerLocation.location : "Not specified");

    const joined = document.createElement("p");
    const joinedDate = seller.createdAt
        ? new Date(seller.createdAt)
        : null;

    joined.textContent = "Member since: " +
        (joinedDate && !Number.isNaN(joinedDate.getTime())
            ? joinedDate.toLocaleDateString()
            : "Not available");

    information.append(name, membership, location, joined);
    container.append(image, information);
}
