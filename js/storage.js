/* ============================================================
   TypeWise – storage layer
   ------------------------------------------------------------
   All persistence lives in this file. The rest of the app only
   talks to `TypeWiseStorage`, so this module can later be
   replaced by a Supabase adapter without touching the typing
   engine, analytics or UI modules.
   ============================================================ */

(function (global) {
  "use strict";

  const PREFIX = "typewise";
  const LAST_ATTEMPT_KEY = PREFIX + ":last-attempt";

  const KEYS = {
    users: PREFIX + ":v1:users",
    session: PREFIX + ":v1:session",
    flash: PREFIX + ":v1:flash",
    attempts: function (userId) {
      return PREFIX + ":v1:attempts:" + userId;
    }
  };

  /* ---------- Low level helpers ---------- */

  function readJSON(storage, key, fallback) {
    try {
      const raw = storage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed === null || parsed === undefined ? fallback : parsed;
    } catch (error) {
      console.warn("[TypeWise] Could not read storage key:", key, error);
      return fallback;
    }
  }

  function writeJSON(storage, key, value) {
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.warn("[TypeWise] Could not write storage key:", key, error);
      return false;
    }
  }

  function removeItem(storage, key) {
    try {
      storage.removeItem(key);
    } catch (error) {
      console.warn("[TypeWise] Could not remove storage key:", key, error);
    }
  }

  function uid(prefix) {
    return (
      (prefix || "id") +
      "_" +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 8)
    );
  }

  function normalizeEmail(email) {
    return String(email || "").trim().toLowerCase();
  }

  function sanitizeUser(user) {
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt
    };
  }

  /* ---------- Users ---------- */

  function getUsers() {
    const users = readJSON(global.localStorage, KEYS.users, []);
    return Array.isArray(users) ? users : [];
  }

  function setUsers(users) {
    return writeJSON(global.localStorage, KEYS.users, users);
  }

  function findUserByEmail(email) {
    const normalized = normalizeEmail(email);
    return getUsers().find((user) => user.email === normalized) || null;
  }

  function findUserById(userId) {
    return getUsers().find((user) => user.id === userId) || null;
  }

  /**
   * Creates a user and opens a session. `passwordHash` must already be
   * hashed by the auth module (auth.js owns credentials).
   */
  function createUser(data) {
    const users = getUsers();
    const user = {
      id: uid("user"),
      name: String(data.name || "").trim(),
      email: normalizeEmail(data.email),
      passwordHash: data.passwordHash,
      createdAt: new Date().toISOString()
    };
    users.push(user);
    setUsers(users);
    setSession(user.id);
    return sanitizeUser(user);
  }

  function updateUser(userId, patch) {
    const users = getUsers();
    const index = users.findIndex((user) => user.id === userId);
    if (index < 0) return null;
    users[index] = Object.assign({}, users[index], patch);
    setUsers(users);
    return sanitizeUser(users[index]);
  }

  /* ---------- Session ---------- */

  function setSession(userId) {
    writeJSON(global.localStorage, KEYS.session, {
      userId: userId,
      startedAt: new Date().toISOString()
    });
  }

  function getSession() {
    const session = readJSON(global.localStorage, KEYS.session, null);
    return session && session.userId ? session : null;
  }

  function clearSession() {
    removeItem(global.localStorage, KEYS.session);
  }

  /**
   * Returns the signed-in user's public profile (never the password hash).
   */
  function getUser() {
    const session = getSession();
    if (!session) return null;
    return sanitizeUser(findUserById(session.userId));
  }

  function getUserById(userId) {
    return sanitizeUser(findUserById(userId));
  }

  function setCurrentUserPasswordHash(passwordHash) {
    const session = getSession();
    if (!session) return false;
    updateUser(session.userId, { passwordHash: passwordHash });
    return true;
  }

  /* ---------- Attempts ---------- */

  function activeUserId() {
    const session = getSession();
    return session ? session.userId : null;
  }

  /**
   * Attempts for the signed-in user (oldest first). Each user has a
   * separate storage key, so accounts can never read each other's data.
   */
  function getAttempts(userId) {
    const id = userId || activeUserId();
    if (!id) return [];
    const attempts = readJSON(global.localStorage, KEYS.attempts(id), []);
    if (!Array.isArray(attempts)) return [];
    return attempts.slice().sort(function (a, b) {
      return new Date(a.createdAt) - new Date(b.createdAt);
    });
  }

  /**
   * Persists one finished attempt. Returns the stored record.
   */
  function saveAttempt(attempt) {
    const userId = activeUserId();
    if (!userId) {
      throw new Error("You must be signed in to save an attempt.");
    }

    const record = Object.assign({}, attempt, {
      id: attempt.id || uid("attempt"),
      userId: userId,
      createdAt: attempt.createdAt || new Date().toISOString()
    });

    const attempts = getAttempts(userId);
    attempts.push(record);
    writeJSON(global.localStorage, KEYS.attempts(userId), attempts);
    return record;
  }

  function getAttemptById(attemptId) {
    return getAttempts().find(function (attempt) {
      return attempt.id === attemptId;
    }) || null;
  }

  /**
   * Removes the signed-in user's attempt history. Account and session
   * stay intact. Returns true when the history was cleared.
   */
  function clearUserData() {
    const userId = activeUserId();
    if (!userId) return false;
    removeItem(global.localStorage, KEYS.attempts(userId));
    return true;
  }

  /**
   * Full local reset (all users, sessions and attempts). Used only for
   * development convenience.
   */
  function clearAllData() {
    try {
      const keys = [];
      for (let i = 0; i < global.localStorage.length; i += 1) {
        const key = global.localStorage.key(i);
        if (key && key.indexOf(PREFIX + ":") === 0) keys.push(key);
      }
      keys.forEach(function (key) {
        global.localStorage.removeItem(key);
      });
      clearLastAttempt();
      return true;
    } catch (error) {
      console.warn("[TypeWise] Could not reset local data.", error);
      return false;
    }
  }

  /* ---------- Hand-off between pages ---------- */

  function saveLastAttempt(attempt) {
    return writeJSON(global.sessionStorage, LAST_ATTEMPT_KEY, attempt);
  }

  function getLastAttempt() {
    return readJSON(global.sessionStorage, LAST_ATTEMPT_KEY, null);
  }

  function clearLastAttempt() {
    removeItem(global.sessionStorage, LAST_ATTEMPT_KEY);
  }

  /* ---------- Flash messages ---------- */

  function setFlash(message, type) {
    return writeJSON(global.sessionStorage, KEYS.flash, {
      message: message,
      type: type || "info"
    });
  }

  function consumeFlash() {
    const flash = readJSON(global.sessionStorage, KEYS.flash, null);
    if (flash) removeItem(global.sessionStorage, KEYS.flash);
    return flash;
  }

  global.TypeWiseStorage = {
    keys: KEYS,
    uid: uid,
    normalizeEmail: normalizeEmail,

    // Users
    getUsers: getUsers,
    findUserByEmail: findUserByEmail,
    createUser: createUser,
    updateUser: updateUser,
    getUser: getUser,
    getUserById: getUserById,
    setCurrentUserPasswordHash: setCurrentUserPasswordHash,

    // Session
    setSession: setSession,
    getSession: getSession,
    clearSession: clearSession,

    // Attempts
    saveAttempt: saveAttempt,
    getAttempts: getAttempts,
    getAttemptById: getAttemptById,
    clearUserData: clearUserData,
    clearAllData: clearAllData,

    // Cross-page attempt hand-off
    saveLastAttempt: saveLastAttempt,
    getLastAttempt: getLastAttempt,
    clearLastAttempt: clearLastAttempt,

    // Feedback messages
    setFlash: setFlash,
    consumeFlash: consumeFlash
  };
})(window);
