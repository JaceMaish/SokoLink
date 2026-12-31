document.addEventListener("DOMContentLoaded", () => {
    const navbar = document.querySelector(".navbar");
    if (!navbar) return;

    const oldNav = navbar.querySelector(".nav-links");
    if (!oldNav) return;
    oldNav.remove();

    const token = localStorage.getItem("blycess_token");

    const actions = document.createElement("div");
    actions.className = "nav-actions";

    // Notification centre
    if (token) {
        const notificationWrapper = document.createElement("div");
        notificationWrapper.className = "notification-wrapper";

        const bell = document.createElement("button");
        bell.type = "button";
        bell.className = "notification-bell";
        bell.setAttribute("aria-label", "Notifications");
        bell.setAttribute("aria-expanded", "false");
        bell.textContent = "🔔";

        const badge = document.createElement("span");
        badge.className = "notification-count";
        badge.hidden = true;
        bell.appendChild(badge);

        const panel = document.createElement("section");
        panel.className = "notification-panel";
        panel.hidden = true;

        const heading = document.createElement("div");
        heading.className = "notification-heading";

        const title = document.createElement("h3");
        title.textContent = "Notifications";

        const markAll = document.createElement("button");
        markAll.type = "button";
        markAll.className = "notification-mark-all";
        markAll.textContent = "Mark all as read";

        heading.append(title, markAll);

        const list = document.createElement("div");
        list.className = "notification-list";
        list.textContent = "Loading notifications...";

        panel.append(heading, list);
        notificationWrapper.append(bell, panel);

        async function loadNotifications() {
            try {
                const response = await fetch("/api/notifications", {
                    headers: { Authorization: "Bearer " + token }
                });

                if (!response.ok) throw new Error("Could not load notifications.");

                const data = await response.json();
                const unread = Number(data.unreadCount) || 0;

                badge.textContent = unread > 99 ? "99+" : String(unread);
                badge.hidden = unread === 0;

                list.replaceChildren();

                if (!data.notifications || data.notifications.length === 0) {
                    const empty = document.createElement("p");
                    empty.className = "notification-empty";
                    empty.textContent = "You are all caught up!";
                    list.appendChild(empty);
                    return;
                }

                data.notifications.forEach(notification => {
                    const item = document.createElement("button");
                    item.type = "button";
                    item.className = "notification-item";
                    if (Number(notification.is_read) === 0) {
                        item.classList.add("unread");
                    }

                    const itemTitle = document.createElement("strong");
                    itemTitle.textContent = notification.title;

                    const message = document.createElement("span");
                    message.textContent = notification.message;

                    const date = document.createElement("small");
                    const created = new Date(notification.created_at);
                    date.textContent = Number.isNaN(created.getTime())
                        ? ""
                        : created.toLocaleString();

                    item.append(itemTitle, message, date);

                    item.addEventListener("click", async () => {
                        try {
                            if (Number(notification.is_read) === 0) {
                                await fetch(
                                    "/api/notifications/" + notification.id + "/read",
                                    {
                                        method: "PATCH",
                                        headers: {
                                            Authorization: "Bearer " + token
                                        }
                                    }
                                );
                            }

                            const destination = notification.link || "/account.html";
                            if (destination.startsWith("/") && !destination.startsWith("//")) {
                                window.location.href = destination;
                            } else {
                                window.location.href = "/account.html";
                            }
                        } catch (error) {
                            window.location.href = "/account.html";
                        }
                    });

                    list.appendChild(item);
                });
            } catch (error) {
                list.textContent = "Unable to load notifications. Please try again.";
            }
        }

        bell.addEventListener("click", async () => {
            const opening = panel.hidden;
            panel.hidden = !opening;
            bell.setAttribute("aria-expanded", String(opening));

            if (opening) await loadNotifications();
        });

        markAll.addEventListener("click", async () => {
            markAll.disabled = true;
            try {
                const response = await fetch("/api/notifications/read-all", {
                    method: "PATCH",
                    headers: { Authorization: "Bearer " + token }
                });
                if (!response.ok) throw new Error("Update failed.");
                await loadNotifications();
            } catch (error) {
                list.textContent = "Could not update notifications. Please try again.";
            } finally {
                markAll.disabled = false;
            }
        });

        notificationWrapper.addEventListener("click", event => {
            event.stopPropagation();
        });

        actions.appendChild(notificationWrapper);
        loadNotifications();
    }

    // Three-dot navigation menu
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
                    headers: { Authorization: "Bearer " + token }
                });
            } catch (error) {
                // Clear the local session if the server is unavailable.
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
        if (opening) {
            const panel = navbar.querySelector(".notification-panel");
            if (panel) panel.hidden = true;
        }
    });

    wrapper.append(toggle, menu);
    actions.appendChild(wrapper);
    navbar.appendChild(actions);

    document.addEventListener("click", event => {
        if (!wrapper.contains(event.target)) {
            menu.hidden = true;
            toggle.setAttribute("aria-expanded", "false");
        }

        const notificationWrapper = navbar.querySelector(".notification-wrapper");
        if (notificationWrapper && !notificationWrapper.contains(event.target)) {
            const panel = notificationWrapper.querySelector(".notification-panel");
            const bell = notificationWrapper.querySelector(".notification-bell");
            panel.hidden = true;
            bell.setAttribute("aria-expanded", "false");
        }
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            menu.hidden = true;
            toggle.setAttribute("aria-expanded", "false");

            const panel = navbar.querySelector(".notification-panel");
            const bell = navbar.querySelector(".notification-bell");
            if (panel) panel.hidden = true;
            if (bell) bell.setAttribute("aria-expanded", "false");
        }
    });
});
