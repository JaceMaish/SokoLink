
document.addEventListener("DOMContentLoaded", () => {

    const API_BASE = "/api";

    // --------------------------------
    // CUSTOMER REGISTRATION
    // --------------------------------

    const registerForm = document.getElementById("registerForm");

    if (registerForm) {
        registerForm.addEventListener("submit", async (event) => {
            event.preventDefault();

            const name = document.getElementById("fullName").value.trim();
            const email = document.getElementById("registerEmail").value.trim();
            const phone = document.getElementById("registerPhone").value.trim();
            const password = document.getElementById("registerPassword").value;
            const message = document.getElementById("registerMessage");

            if (!name || !email || !phone || password.length < 8) {
                showMessage(
                    message,
                    "Please complete all fields. Password must have at least 8 characters.",
                    true
                );
                return;
            }

            const button = registerForm.querySelector("button[type='submit']");
            button.disabled = true;
            button.textContent = "Creating account...";

            try {
                const response = await fetch(`${API_BASE}/auth/register`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        name,
                        email,
                        phone,
                        password
                    })
                });

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.message || "Registration failed.");
                }

                showMessage(
                    message,
                    "Account created successfully! You can now log in."
                );

                registerForm.reset();

            } catch (error) {
                showMessage(
                    message,
                    error.message || "Could not connect to the server.",
                    true
                );
            } finally {
                button.disabled = false;
                button.textContent = "Create Account";
            }
        });
    }

    // --------------------------------
    // CUSTOMER LOGIN
    // --------------------------------

    const loginForm = document.getElementById("loginForm");

    if (loginForm) {
        loginForm.addEventListener("submit", async (event) => {
            event.preventDefault();

            const email = document.getElementById("loginEmail").value.trim();
            const password = document.getElementById("loginPassword").value;
            const message = document.getElementById("loginMessage");

            const button = loginForm.querySelector("button[type='submit']");
            button.disabled = true;
            button.textContent = "Logging in...";

            try {
                const response = await fetch(`${API_BASE}/auth/login`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        email,
                        password
                    })
                });

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.message || "Login failed.");
                }

                localStorage.setItem("blycess_token", data.token);
                localStorage.setItem("blycess_user", JSON.stringify(data.user));

                showMessage(message, "Login successful! Opening your account...");

                window.location.href = "account.html";

            } catch (error) {
                showMessage(
                    message,
                    error.message || "Could not connect to the server.",
                    true
                );
            } finally {
                button.disabled = false;
                button.textContent = "Login";
            }
        });
    }

});

// --------------------------------
// DISPLAY MESSAGES
// --------------------------------

function showMessage(element, text, isError = false) {
    element.textContent = text;
    element.className = isError
        ? "form-message error"
        : "form-message";

    element.style.display = "block";
}
