
document.addEventListener("DOMContentLoaded", () => {
    const navbar = document.querySelector(".navbar");
    if (!navbar) return;

    const oldNav = navbar.querySelector(".nav-links");
    if (!oldNav) return;

    oldNav.remove();

    const wrapper = document.createElement("div");
    wrapper.className = "nav-menu-wrapper";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "nav-menu-toggle";
    toggle.textContent = "⋮";
    toggle.setAttribute("aria-label", "Open navigation menu");
    toggle.setAttribute("aria-expanded", "false");

    const menu = document.createElement("nav");
    menu.className = "nav-dropdown";
    menu.hidden = true;

    const links = [
        ["Home", "index.html"],
        ["Marketplace", "marketplace.html"],
        ["Sell Product", "sell.html"],
        ["My Account", "account.html"]
    ];

    links.forEach(([label, href]) => {
        const link = document.createElement("a");
        link.href = href;
        link.textContent = label;
        menu.appendChild(link);
    });

    const token = localStorage.getItem("blycess_token");

    if (token) {
        const logout = document.createElement("button");
        logout.type = "button";
        logout.id = "logoutButton";
        logout.className = "nav-logout";
        logout.textContent = "Logout";

        logout.addEventListener("click", async () => {
            try {
                await fetch("/api/auth/logout", {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                });
            } catch (error) {
                // Clear the local session even if the server is unavailable.
            }

            localStorage.removeItem("blycess_token");
            localStorage.removeItem("blycess_user");
            window.location.href = "login.html";
        });

        menu.appendChild(logout);
    } else {
        [["Register", "register.html"], ["Login", "login.html"]]
            .forEach(([label, href]) => {
                const link = document.createElement("a");
                link.href = href;
                link.textContent = label;
                menu.appendChild(link);
            });
    }

    toggle.addEventListener("click", () => {
        const opening = menu.hidden;
        menu.hidden = !opening;
        toggle.setAttribute("aria-expanded", String(opening));
    });

    document.addEventListener("click", event => {
        if (!wrapper.contains(event.target)) {
            menu.hidden = true;
            toggle.setAttribute("aria-expanded", "false");
        }
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            menu.hidden = true;
            toggle.setAttribute("aria-expanded", "false");
        }
    });

    wrapper.appendChild(toggle);
    wrapper.appendChild(menu);
    navbar.appendChild(wrapper);
});
