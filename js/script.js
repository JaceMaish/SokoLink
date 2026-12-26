const STORAGE_KEY = "sokolink_products";

const sampleProducts = [
    {
        id: "sample-1",
        name: "Samsung Smartphone",
        price: 18000,
        category: "Electronics",
        description: "A smartphone in good condition.",
        location: "Nairobi",
        phone: "254700000000",
        image: "https://placehold.co/600x400?text=Samsung+Phone"
    },
    {
        id: "sample-2",
        name: "Casual Sneakers",
        price: 2500,
        category: "Fashion",
        description: "Comfortable everyday sneakers.",
        location: "Nairobi",
        phone: "254700000000",
        image: "https://placehold.co/600x400?text=Sneakers"
    },
    {
        id: "sample-3",
        name: "Modern Sofa",
        price: 22000,
        category: "Furniture",
        description: "A comfortable sofa for your home.",
        location: "Meru",
        phone: "254700000000",
        image: "https://placehold.co/600x400?text=Sofa"
    }
];

function getProducts() {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved === null) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sampleProducts));
        return sampleProducts;
    }

    try {
        return JSON.parse(saved);
    } catch {
        return sampleProducts;
    }
}

function saveProducts(products) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
}

function formatPrice(price) {
    return "KSh " + Number(price).toLocaleString("en-KE");
}

function displayProducts(products, containerId = "productGrid") {
    const container = document.getElementById(containerId);

    if (!container) return;

    container.replaceChildren();

    if (products.length === 0) {
        const message = document.createElement("p");
        message.className = "empty-message";
        message.textContent = "No products found. Try another search.";
        container.appendChild(message);
        return;
    }

    products.forEach(product => {
        const card = document.createElement("article");
        card.className = "product-card";

        const image = document.createElement("img");
        image.className = "product-image";
        image.src = product.image || "https://placehold.co/600x400?text=Product";
        image.alt = product.name;
        image.onerror = () => {
            image.src = "https://placehold.co/600x400?text=Product";
        };

        const info = document.createElement("div");
        info.className = "product-info";

        const name = document.createElement("h3");
        name.textContent = product.name;

        const category = document.createElement("p");
        category.className = "product-category";
        category.textContent = product.category;

        const price = document.createElement("p");
        price.className = "product-price";
        price.textContent = formatPrice(product.price);

        const description = document.createElement("p");
        description.className = "product-description";
        description.textContent = product.description || "";

        const location = document.createElement("p");
        location.className = "product-location";
        location.textContent = "Location: " + (product.location || "Not specified");

        const whatsapp = document.createElement("a");
        whatsapp.className = "whatsapp-button";
        whatsapp.textContent = "Contact Seller on WhatsApp";

        const phone = String(product.phone || "").replace(/\D/g, "");
        const message = encodeURIComponent(
            "Hello, I am interested in your product: " + product.name
        );

        if (/^254\d{9}$/.test(phone)) {
            whatsapp.href = `https://wa.me/${phone}?text=${message}`;
            whatsapp.target = "_blank";
            whatsapp.rel = "noopener noreferrer";
        } else {
            whatsapp.href = "#";
            whatsapp.textContent = "Seller contact unavailable";
        }

        info.append(name, category, price, description, location, whatsapp);
        card.append(image, info);
        container.appendChild(card);
    });
}

function searchProducts() {
    const searchInput = document.getElementById("searchInput");
    if (!searchInput) return;

    const searchTerm = searchInput.value.toLowerCase().trim();

    const filtered = getProducts().filter(product =>
        product.name.toLowerCase().includes(searchTerm) ||
        product.category.toLowerCase().includes(searchTerm) ||
        (product.location || "").toLowerCase().includes(searchTerm)
    );

    displayProducts(filtered);
}

function filterCategory(category) {
    const filtered = category === "All Items"
        ? getProducts()
        : getProducts().filter(product => product.category === category);

    displayProducts(filtered);

    document.querySelectorAll(".category-button").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.category === category
        );
    });
}

function setupProductPage() {
    const grid = document.getElementById("productGrid");
    if (!grid) return;

    displayProducts(getProducts());

    document.querySelectorAll(".category-button").forEach(button => {
        button.addEventListener("click", () => {
            filterCategory(button.dataset.category);
        });
    });

    const searchInput = document.getElementById("searchInput");

    if (searchInput) {
        searchInput.addEventListener("input", searchProducts);
    }
}

function setupSellForm() {
    const form = document.getElementById("advertForm");
    if (!form) return;

    const imageInput = document.getElementById("productImage");
    const preview = document.getElementById("imagePreview");
    const messageBox = document.getElementById("formMessage");

    imageInput.addEventListener("change", () => {
        const file = imageInput.files[0];

        if (!file) {
            preview.style.display = "none";
            return;
        }

        if (!file.type.startsWith("image/")) {
            alert("Please choose an image file.");
            imageInput.value = "";
            return;
        }

        if (file.size > 1024 * 1024) {
            alert("Please choose an image smaller than 1 MB for this demo.");
            imageInput.value = "";
            preview.style.display = "none";
            return;
        }

        const reader = new FileReader();

        reader.onload = () => {
            preview.src = reader.result;
            preview.style.display = "block";
        };

        reader.readAsDataURL(file);
    });

    form.addEventListener("submit", event => {
        event.preventDefault();

        const file = imageInput.files[0];

        if (!file) {
            showFormMessage(messageBox, "Please choose a product image.", true);
            return;
        }

        const reader = new FileReader();

        reader.onload = () => {
            const product = {
                id: Date.now().toString(),
                name: document.getElementById("productName").value.trim(),
                price: Number(document.getElementById("productPrice").value),
                category: document.getElementById("productCategory").value,
                description: document.getElementById("productDescription").value.trim(),
                location: document.getElementById("productLocation").value.trim(),
                phone: document.getElementById("sellerPhone").value.trim(),
                image: reader.result
            };

            if (
                !product.name ||
                !product.price ||
                product.price <= 0 ||
                !product.category ||
                !product.phone
            ) {
                showFormMessage(messageBox, "Please complete all required fields.", true);
                return;
            }

            const products = getProducts();
            products.unshift(product);

            try {
                saveProducts(products);
                form.reset();
                preview.style.display = "none";
                showFormMessage(messageBox, "Your product has been advertised successfully!");
            } catch (error) {
                showFormMessage(
                    messageBox,
                    "Your image may be too large for browser storage. Try a smaller image.",
                    true
                );
            }
        };

        reader.readAsDataURL(file);
    });
}

function showFormMessage(element, message, isError = false) {
    element.textContent = message;
    element.className = isError ? "form-message error" : "form-message";
    element.style.display = "block";
}

function setupAccountPage() {
    const container = document.getElementById("accountProducts");
    if (!container) return;

    displayProducts(getProducts(), "accountProducts");
}

document.addEventListener("DOMContentLoaded", () => {
    setupProductPage();
    setupSellForm();
    setupAccountPage();
});