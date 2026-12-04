/* ============================================================
   TypeWise – authentication (prototype)
   ------------------------------------------------------------
   Local, demo-only authentication built on localStorage.
   It is intentionally isolated behind TypeWiseAuth so it can be
   swapped for Supabase Authentication later.

   NOTE: this is NOT production-secure. Passwords are hashed with
   a non-cryptographic demo hash and stored in the browser.
   ============================================================ */

(function (global) {
  "use strict";

  const storage = global.TypeWiseStorage;
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
  const MIN_PASSWORD_LENGTH = 8;
  const MIN_NAME_LENGTH = 2;

  const PROTECTED_PAGES = ["practice", "dashboard", "results"];
  const GUEST_ONLY_PAGES = ["login", "register"];

  function demoHash(value) {
    // Demo-only hash: fast, deterministic, and clearly not cryptography.
    const source = "typewise::" + String(value);
    let h1 = 0x811c9dc5;
    let h2 = 0x1b873593;
    for (let i = 0; i < source.length; i += 1) {
      const code = source.charCodeAt(i);
      h1 = Math.imul(h1 ^ code, 16777619);
      h2 = Math.imul(h2 ^ code, 2246822519);
    }
    return "demo$" + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
  }

  function validateEmail(email) {
    const value = String(email || "").trim();
    if (!value) return "Email is required.";
    if (!EMAIL_PATTERN.test(value)) return "Enter a valid email address.";
    return "";
  }

  function validatePassword(password) {
    const value = String(password || "");
    if (!value) return "Password is required.";
    if (value.length < MIN_PASSWORD_LENGTH) {
      return "Use at least " + MIN_PASSWORD_LENGTH + " characters.";
    }
    return "";
  }

  /* ---------- Registration ---------- */

  function register(data) {
    const name = String((data && data.name) || "").trim();
    const email = String((data && data.email) || "").trim();
    const password = String((data && data.password) || "");
    const confirmPassword = String((data && data.confirmPassword) || "");
    const errors = {};

    if (!name) {
      errors.name = "Full name is required.";
    } else if (name.length < MIN_NAME_LENGTH) {
      errors.name = "Name must be at least " + MIN_NAME_LENGTH + " characters.";
    }

    const emailError = validateEmail(email);
    if (emailError) {
      errors.email = emailError;
    } else if (storage.findUserByEmail(email)) {
      errors.email = "An account with this email already exists.";
    }

    const passwordError = validatePassword(password);
    if (passwordError) {
      errors.password = passwordError;
    }

    if (!confirmPassword) {
      errors.confirmPassword = "Please confirm your password.";
    } else if (password && confirmPassword !== password) {
      errors.confirmPassword = "Passwords do not match.";
    }

    if (Object.keys(errors).length > 0) {
      return { ok: false, errors: errors, message: "Please fix the highlighted fields." };
    }

    const user = storage.createUser({
      name: name,
      email: email,
      passwordHash: demoHash(password)
    });

    if (!user) {
      return {
        ok: false,
        errors: {},
        message: "Could not create your account. Is browser storage available?"
      };
    }

    storage.setFlash("Welcome to TypeWise, " + user.name.split(" ")[0] + "!", "success");
    return { ok: true, user: user };
  }

  /* ---------- Login ---------- */

  function login(data) {
    const email = String((data && data.email) || "").trim();
    const password = String((data && data.password) || "");
    const errors = {};

    const emailError = validateEmail(email);
    if (emailError) errors.email = emailError;

    if (!password) errors.password = "Password is required.";

    if (Object.keys(errors).length > 0) {
      return { ok: false, errors: errors, message: "Please fix the highlighted fields." };
    }

    const record = storage.findUserByEmail(email);
    if (!record || record.passwordHash !== demoHash(password)) {
      return {
        ok: false,
        errors: { password: "Email or password is incorrect." },
        message: "Email or password is incorrect."
      };
    }

    storage.setSession(record.id);
    storage.setFlash("Welcome back, " + record.name.split(" ")[0] + "!", "success");
    return { ok: true, user: storage.getUser() };
  }

  function logout(redirect) {
    storage.clearSession();
    storage.clearLastAttempt();
    storage.setFlash("You have been signed out.", "info");
    if (redirect !== false) {
      global.location.href = loginPath();
    }
  }

  /* ---------- Routing helpers ---------- */

  function inPagesFolder() {
    return global.location.pathname.indexOf("/pages/") !== -1;
  }

  function loginPath() {
    return inPagesFolder() ? "login.html" : "pages/login.html";
  }

  function dashboardPath() {
    return inPagesFolder() ? "dashboard.html" : "pages/dashboard.html";
  }

  function currentFile() {
    const parts = global.location.pathname.split("/");
    return parts[parts.length - 1] || "index.html";
  }

  /**
   * Reads the ?next= redirect target. Only local .html pages are accepted
   * to avoid open-redirects.
   */
  function nextTarget() {
    try {
      const params = new URLSearchParams(global.location.search);
      const next = params.get("next");
      if (next && /^[a-z0-9-]+\.html$/i.test(next)) return next;
    } catch (error) {
      /* ignore malformed query strings */
    }
    return dashboardPath();
  }

  /* ---------- Page guards ---------- */

  function requireAuth() {
    const user = storage.getUser();
    if (user) return user;
    const target = currentFile() + global.location.search;
    global.location.replace(loginPath() + "?next=" + encodeURIComponent(target));
    return null;
  }

  function guardPage() {
    const page = document.body ? document.body.dataset.page : "";
    const user = storage.getUser();

    if (PROTECTED_PAGES.indexOf(page) !== -1 && !user) {
      const target = currentFile() + global.location.search;
      global.location.replace(loginPath() + "?next=" + encodeURIComponent(target));
      return;
    }

    if (GUEST_ONLY_PAGES.indexOf(page) !== -1 && user) {
      global.location.replace(dashboardPath());
    }
  }

  /* ---------- Auth page forms ---------- */

  function setFieldError(input, errorEl, message) {
    if (!input || !errorEl) return;
    errorEl.textContent = message || "";
    if (message) {
      input.setAttribute("aria-invalid", "true");
    } else {
      input.removeAttribute("aria-invalid");
    }
  }

  function showAlert(el, message, success) {
    if (!el) return;
    el.textContent = message || "";
    el.hidden = !message;
    el.classList.toggle("is-success", Boolean(success));
  }

  function wireLoginForm() {
    const form = document.getElementById("loginForm");
    if (!form) return;

    const email = document.getElementById("loginEmail");
    const password = document.getElementById("loginPassword");
    const emailError = document.getElementById("loginEmailError");
    const passwordError = document.getElementById("loginPasswordError");
    const alertBox = document.getElementById("loginError");
    const submit = document.getElementById("loginSubmit");

    [email, password].forEach(function (input) {
      if (!input) return;
      input.addEventListener("input", function () {
        setFieldError(input, document.getElementById(
          input.id === "loginEmail" ? "loginEmailError" : "loginPasswordError"
        ), "");
        showAlert(alertBox, "");
      });
    });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      showAlert(alertBox, "");

      const result = login({ email: email.value, password: password.value });
      if (!result.ok) {
        const errors = result.errors || {};
        setFieldError(email, emailError, errors.email || "");
        setFieldError(password, passwordError, errors.password || "");
        showAlert(alertBox, result.message || "Could not sign in.");
        if (submit) submit.disabled = false;
        return;
      }

      if (submit) {
        submit.disabled = true;
        submit.textContent = "Signing in...";
      }
      global.location.href = nextTarget();
    });
  }

  function wireRegisterForm() {
    const form = document.getElementById("registerForm");
    if (!form) return;

    const name = document.getElementById("registerName");
    const email = document.getElementById("registerEmail");
    const password = document.getElementById("registerPassword");
    const confirm = document.getElementById("registerConfirm");
    const alertBox = document.getElementById("registerError");
    const submit = document.getElementById("registerSubmit");

    const fields = [
      [name, "registerNameError"],
      [email, "registerEmailError"],
      [password, "registerPasswordError"],
      [confirm, "registerConfirmError"]
    ];

    fields.forEach(function (pair) {
      const input = pair[0];
      if (!input) return;
      input.addEventListener("input", function () {
        setFieldError(input, document.getElementById(pair[1]), "");
        showAlert(alertBox, "");
      });
    });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      showAlert(alertBox, "");

      const result = register({
        name: name.value,
        email: email.value,
        password: password.value,
        confirmPassword: confirm.value
      });

      if (!result.ok) {
        const errors = result.errors || {};
        setFieldError(name, document.getElementById("registerNameError"), errors.name || "");
        setFieldError(email, document.getElementById("registerEmailError"), errors.email || "");
        setFieldError(password, document.getElementById("registerPasswordError"), errors.password || "");
        setFieldError(confirm, document.getElementById("registerConfirmError"), errors.confirmPassword || "");
        showAlert(alertBox, result.message || "Could not create your account.");
        return;
      }

      if (submit) {
        submit.disabled = true;
        submit.textContent = "Creating account...";
      }
      global.location.href = dashboardPath();
    });
  }

  // Guards run immediately: scripts sit at the end of <body>, so the
  // body dataset is available before any page module renders content.
  guardPage();

  global.TypeWiseAuth = {
    register: register,
    login: login,
    logout: logout,
    requireAuth: requireAuth,
    getCurrentUser: function () {
      return storage.getUser();
    },
    isAuthenticated: function () {
      return Boolean(storage.getUser());
    },
    loginPath: loginPath,
    dashboardPath: dashboardPath,
    nextTarget: nextTarget,
    initForms: function () {
      wireLoginForm();
      wireRegisterForm();
    }
  };

  document.addEventListener("DOMContentLoaded", function () {
    global.TypeWiseAuth.initForms();
  });
})(window);
