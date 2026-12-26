document.addEventListener("DOMContentLoaded", () => {
    const registerForm = document.getElementById("registerForm");
    const loginForm = document.getElementById("loginForm");

    if (registerForm) {
        registerForm.addEventListener("submit", event => {
            event.preventDefault();

            const name = document.getElementById("fullName").value.trim();
            const email = document.getElementById("registerEmail").value.trim();
            const phone = document.getElementById("registerPhone").value.trim();
            const password = document.getElementById("registerPassword").value;

            const message = document.getElementById("registerMessage");

            if (!name || !email || !phone || password.length < 8) {
                showMessage(message, "Please complete all fields. Your password must have at least 8 characters.", true);
                return;
            }

            showMessage(
                message,
                "Your registration form is working! Real account creation will be enabled when we connect the backend."
            );

            registerForm.reset();
        });
    }

    if (loginForm) {
        loginForm.addEventListener("submit", event => {
            event.preventDefault();

            const message = document.getElementById("loginMessage");

            showMessage(
                message,
                "The login page is ready, but real login needs a secure backend. We will connect it in a later step.",
                true
            );
        });
    }
});

function showMessage(element, text, isError = false) {
    element.textContent = text;
    element.className = isError
        ? "form-message error"
        : "form-message";

    element.style.display = "block";
}