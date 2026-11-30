const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");

async function readJsonResponse(response) {
  const body = await response.text();
  let data;

  try {
    data = JSON.parse(body);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Invalid server response (HTTP ${response.status})`);
    }
    throw error;
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`Invalid server response (HTTP ${response.status})`);
  }

  return data;
}

if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const email = e.target.email.value;
    const password = e.target.password.value;

    try {
      const res = await fetch("/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });

      const data = await readJsonResponse(res);

      if (!res.ok) {
        throw new Error(data.message || "Login failed");
      }

      if (window.toast) {
        window.toast.success("Login successful!", "Welcome back");
      }
      setTimeout(() => {
        window.location.href = "/dashboard.html";
      }, 500);
    } catch (error) {
      if (window.toast) {
        window.toast.error(error.message, "Login Failed");
      }
    }
  });
}

if (signupForm) {
  signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const username = e.target.username.value;
    const email = e.target.email.value;
    const password = e.target.password.value;
    const confirmPassword = e.target.confirmPassword.value;

    if (password !== confirmPassword) {
      if (window.toast) {
        window.toast.error("Passwords do not match", "Registration Failed");
      }
      return;
    }

    try {
      const res = await fetch("/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ username, email, password, confirmPassword }),
      });

      const data = await readJsonResponse(res);

      if (!res.ok) {
        throw new Error(data.message || "Registration failed");
      }

      if (window.toast) {
        window.toast.success("Account created successfully!", "Welcome to MicroSec");
      }
      setTimeout(() => {
        window.location.href = "/login.html";
      }, 1000);
    } catch (error) {
      if (window.toast) {
        window.toast.error(error.message, "Registration Failed");
      }
    }
  });
}

const forgotPasswordForm = document.getElementById("forgot-password-form");

if (forgotPasswordForm) {
  forgotPasswordForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const email = e.target.email.value;

    try {
      const res = await fetch("/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email }),
      });

      const data = await readJsonResponse(res);

      if (!res.ok) {
        throw new Error(data.message || "Request failed");
      }

      if (window.toast) {
        window.toast.success("If that email exists, a reset link has been sent.", "Check Your Email");
      }
      e.target.reset();
    } catch (error) {
      if (window.toast) {
        window.toast.error(error.message, "Request Failed");
      }
    }
  });
}

const resetPasswordForm = document.getElementById("reset-password-form");

if (resetPasswordForm) {
  const urlParams = new URLSearchParams(window.location.search);
  const token = urlParams.get("token");

  const tokenInput = document.getElementById("token");
  if (tokenInput && token) {
    tokenInput.value = token;
  }

  resetPasswordForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const password = e.target.password.value;
    const confirmPassword = e.target.confirmPassword.value;
    const token = e.target.token.value;

    if (password !== confirmPassword) {
      if (window.toast) {
        window.toast.error("Passwords do not match", "Reset Failed");
      }
      return;
    }

    if (!token) {
      if (window.toast) {
        window.toast.error("Missing reset token", "Reset Failed");
      }
      return;
    }

    try {
      const res = await fetch("/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ token, password, confirmPassword }),
      });

      const data = await readJsonResponse(res);

      if (!res.ok) {
        throw new Error(data.message || "Reset failed");
      }

      if (window.toast) {
        window.toast.success("Password reset successfully. Please login with your new password.", "Success");
      }
      setTimeout(() => {
        window.location.href = "/login.html?reset=success";
      }, 1000);
    } catch (error) {
      if (window.toast) {
        window.toast.error(error.message, "Reset Failed");
      }
    }
  });
}

if (loginForm) {
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("reset") === "success") {
    if (window.toast) {
      window.toast.success("Password reset successfully. Please login with your new password.", "Success");
    }
  }
}