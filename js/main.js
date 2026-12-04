/* ============================================================
   TypeWise – shared UI behaviour (navigation, toasts, reveal)
   ============================================================ */

(function (global) {
  "use strict";

  const storage = global.TypeWiseStorage;

  function toastContainer() {
    let container = document.querySelector(".toast-stack");
    if (container) return container;
    container = document.createElement("div");
    container.className = "toast-stack";
    container.setAttribute("aria-live", "polite");
    container.setAttribute("aria-atomic", "false");
    document.body.appendChild(container);
    return container;
  }

  /**
   * Small transient message. type: "info" | "success" | "error".
   */
  function toast(message, type) {
    if (!message) return;
    const container = toastContainer();
    const node = document.createElement("div");
    node.className = "toast toast--" + (type || "info");
    node.textContent = message;
    container.appendChild(node);

    global.requestAnimationFrame(function () {
      node.classList.add("is-visible");
    });

    global.setTimeout(function () {
      node.classList.remove("is-visible");
      global.setTimeout(function () {
        node.remove();
      }, 250);
    }, 3400);
  }

  function initNav() {
    const toggle = document.getElementById("navToggle");
    const links = document.getElementById("navLinks");
    if (!toggle || !links) return;

    function close() {
      document.body.classList.remove("nav-open");
      toggle.setAttribute("aria-expanded", "false");
    }

    toggle.addEventListener("click", function () {
      const isOpen = document.body.classList.toggle("nav-open");
      toggle.setAttribute("aria-expanded", String(isOpen));
    });

    links.addEventListener("click", function (event) {
      if (event.target.closest("a")) close();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") close();
    });

    global.addEventListener("resize", function () {
      if (global.innerWidth > 860) close();
    });
  }

  function initActiveLink() {
    const page = document.body.dataset.page;
    if (!page) return;
    document.querySelectorAll("[data-nav]").forEach(function (link) {
      if (link.dataset.nav === page) {
        link.classList.add("active");
        link.setAttribute("aria-current", "page");
      }
    });
  }

  function initAuthNav() {
    const authLink = document.querySelector("[data-auth-link]");
    const authCta = document.querySelector("[data-auth-cta]");
    if (!authLink || !authCta || !global.TypeWiseAuth) return;

    const user = global.TypeWiseAuth.getCurrentUser();
    if (!user) return;

    const firstName = String(user.name || "Student").split(" ")[0];
    const href = authLink.getAttribute("href") || "";
    authLink.textContent = "Hi, " + firstName;
    authLink.setAttribute("href", href.replace("login.html", "dashboard.html"));

    authCta.textContent = "Log out";
    authCta.setAttribute("href", "#");
    authCta.addEventListener("click", function (event) {
      event.preventDefault();
      global.TypeWiseAuth.logout();
    });
  }

  function initReveal() {
    const items = document.querySelectorAll(".reveal");
    if (!items.length) return;

    const reducedMotion = global.matchMedia &&
      global.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!("IntersectionObserver" in global) || reducedMotion) {
      items.forEach(function (item) {
        item.classList.add("is-visible");
      });
      return;
    }

    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });

    items.forEach(function (item) {
      observer.observe(item);
    });
  }

  function initFlash() {
    if (!storage) return;
    const flash = storage.consumeFlash();
    if (!flash || !flash.message) return;
    toast(flash.message, flash.type);
  }

  function initFooterYear() {
    document.querySelectorAll("[data-year]").forEach(function (node) {
      node.textContent = String(new Date().getFullYear());
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initNav();
    initActiveLink();
    initAuthNav();
    initReveal();
    initFlash();
    initFooterYear();
  });

  global.TypeWiseUI = {
    toast: toast
  };
})(window);
