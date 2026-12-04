/* ============================================================
   TypeWise – typing engine & practice page
   ------------------------------------------------------------
   `TypingEngine` contains the test logic only (no DOM). The page
   controller below binds it to the practice interface. Statistics
   come from TypeWiseAnalytics so formulas live in one place.
   ============================================================ */

(function (global) {
  "use strict";

  const analytics = global.TypeWiseAnalytics;
  const storage = global.TypeWiseStorage;

  const PASSAGES = [
    {
      title: "The quiet morning",
      text: "The quiet morning air drifted through the open window while the city slowly woke. A student sat at a small desk, determined to turn an ordinary skill into something precise and fast."
    },
    {
      title: "Practice with purpose",
      text: "Practice with purpose means paying attention to every keystroke instead of simply typing quickly. Slow down, notice your weak letters, and let accuracy become your natural rhythm."
    },
    {
      title: "Building good habits",
      text: "Building good habits takes patience and repetition. A short daily session is far more useful than one long burst of effort. Consistency turns awkward movements into smooth, automatic actions."
    },
    {
      title: "The craft of writing",
      text: "Writing well is a craft that rewards careful thought. Clear sentences begin with clear ideas, and the keyboard should never become a barrier between your mind and the page."
    },
    {
      title: "Data and decisions",
      text: "Data becomes valuable when it helps us make better decisions. A simple chart can reveal a pattern that numbers alone might hide, turning a messy list of results into a useful story."
    },
    {
      title: "A steady rhythm",
      text: "Speed follows accuracy, not the other way around. Keep your wrists relaxed, keep your eyes on the text, and allow a steady rhythm to build. Rushed fingers create mistakes that cost more time."
    },
    {
      title: "Learning from mistakes",
      text: "Every mistake is a small clue about where your attention slipped. Review the letters you miss most often, practice them in short words, and watch those errors slowly disappear."
    },
    {
      title: "The long project",
      text: "A long project is completed one focused hour at a time. Break the work into small pieces, check your progress often, and remember that steady improvement beats a single dramatic leap."
    }
  ];

  /* ---------- Engine (pure logic) ---------- */

  class TypingEngine {
    constructor(passage) {
      this.reset(passage);
    }

    reset(passage) {
      this.passage = passage || "";
      this.typed = [];
      this.position = 0;
      this.errors = [];
      this.totalKeystrokes = 0;
      this.correctKeystrokes = 0;
      this.longestStreak = 0;
      this.currentStreak = 0;
      this.startedAt = null;
      this.finished = false;
    }

    start(now) {
      if (this.startedAt === null) {
        this.startedAt = now || Date.now();
      }
    }

    get elapsedMs() {
      if (this.startedAt === null) return 0;
      return Date.now() - this.startedAt;
    }

    /**
     * Records one printable keystroke. Errors are recorded permanently,
     * so correcting with backspace never removes an error event.
     */
    typeCharacter(character, now) {
      if (this.finished) return { status: "finished" };
      if (typeof character !== "string" || character.length === 0) {
        return { status: "ignored" };
      }

      const time = now || Date.now();
      this.start(time);

      const expected = this.passage[this.position];
      if (expected === undefined) {
        this.finished = true;
        return { status: "complete", index: this.position - 1 };
      }

      const isCorrect = character === expected;
      this.totalKeystrokes += 1;

      if (isCorrect) {
        this.correctKeystrokes += 1;
        this.currentStreak += 1;
        if (this.currentStreak > this.longestStreak) {
          this.longestStreak = this.currentStreak;
        }
      } else {
        this.currentStreak = 0;
        this.errors.push({
          expected: expected,
          actual: character,
          position: this.position,
          timestamp: Math.max(0, Math.round(time - this.startedAt))
        });
      }

      const index = this.position;
      this.typed[index] = character;
      this.position += 1;

      const complete = this.position >= this.passage.length;
      if (complete) this.finished = true;

      return {
        status: complete ? "complete" : "typed",
        index: index,
        isCorrect: isCorrect,
        expected: expected,
        character: character
      };
    }

    backspace() {
      if (this.finished || this.position === 0) return { status: "empty" };
      this.position -= 1;
      this.typed.pop();
      return { status: "deleted", index: this.position };
    }

    getStats(now) {
      const elapsed = this.startedAt === null ? 0 : Math.max(0, (now || Date.now()) - this.startedAt);
      return {
        elapsedMs: elapsed,
        wpm: analytics.calculateWPM(this.correctKeystrokes, elapsed),
        accuracy: analytics.calculateAccuracy(this.correctKeystrokes, this.totalKeystrokes),
        correct: this.correctKeystrokes,
        incorrect: this.totalKeystrokes - this.correctKeystrokes,
        currentStreak: this.currentStreak,
        longestStreak: this.longestStreak,
        progress: this.passage.length ? this.position / this.passage.length : 0
      };
    }

    buildResult(options) {
      const opts = options || {};
      const durationLimitSec = Number(opts.durationLimitSec) || 60;
      const completed = Boolean(opts.completed);
      let elapsedMs = Math.max(0, Number(opts.elapsedMs) || this.elapsedMs);

      if (!completed) {
        elapsedMs = Math.min(elapsedMs, durationLimitSec * 1000);
      }

      return {
        passageTitle: opts.passageTitle || "Practice passage",
        completed: completed,
        durationLimitSec: durationLimitSec,
        durationSec: Math.max(0, Math.round(elapsedMs / 1000)),
        wpm: analytics.round(analytics.calculateWPM(this.correctKeystrokes, elapsedMs), 1),
        accuracy: analytics.round(
          analytics.calculateAccuracy(this.correctKeystrokes, this.totalKeystrokes),
          1
        ),
        correct: this.correctKeystrokes,
        incorrect: this.totalKeystrokes - this.correctKeystrokes,
        totalKeystrokes: this.totalKeystrokes,
        longestStreak: this.longestStreak,
        errors: this.errors.slice()
      };
    }
  }

  /* ---------- Practice page controller ---------- */

  function initPracticePage() {
    const card = document.getElementById("typingCard");
    if (!card) return;

    const auth = global.TypeWiseAuth;
    if (!auth || !auth.getCurrentUser()) {
      global.location.replace("login.html?next=practice.html");
      return;
    }

    const el = {
      card: card,
      passage: document.getElementById("passage"),
      passageTitle: document.getElementById("passageTitle"),
      input: document.getElementById("typingInput"),
      overlay: document.getElementById("focusOverlay"),
      progressFill: document.getElementById("progressFill"),
      progressText: document.getElementById("progressText"),
      status: document.getElementById("typingStatus"),
      wpm: document.getElementById("liveWpm"),
      accuracy: document.getElementById("liveAccuracy"),
      correct: document.getElementById("liveCorrect"),
      incorrect: document.getElementById("liveIncorrect"),
      streak: document.getElementById("liveStreak"),
      time: document.getElementById("liveTime"),
      durationPicker: document.getElementById("durationPicker"),
      restart: document.getElementById("restartBtn"),
      newPassage: document.getElementById("newPassageBtn")
    };

    let engine = new TypingEngine("");
    let passage = null;
    let passageIndex = -1;
    let duration = 60;
    let timerId = null;
    let started = false;
    let ended = false;
    let cursorIndex = 0;

    function toast(message, type) {
      if (global.TypeWiseUI && global.TypeWiseUI.toast) {
        global.TypeWiseUI.toast(message, type);
      }
    }

    function pickPassage() {
      let next = passageIndex;
      if (PASSAGES.length > 1) {
        while (next === passageIndex) {
          next = Math.floor(Math.random() * PASSAGES.length);
        }
      } else {
        next = 0;
      }
      passageIndex = next;
      passage = PASSAGES[next];
    }

    function setStatus(text, state) {
      if (!el.status) return;
      el.status.textContent = text;
      el.status.classList.toggle("is-running", state === "running");
      el.status.classList.toggle("is-done", state === "done");
    }

    function moveCursor(index) {
      const previous = el.passage.querySelector(".char.current");
      if (previous) previous.classList.remove("current");
      const next = el.passage.children[index];
      if (next) next.classList.add("current");
      cursorIndex = index;
    }

    function renderPassage() {
      el.passage.innerHTML = "";
      const fragment = document.createDocumentFragment();

      Array.from(passage.text).forEach(function (character, index) {
        const span = document.createElement("span");
        span.className = "char" + (character === " " ? " is-space" : "");
        span.textContent = character;
        span.dataset.index = String(index);
        fragment.appendChild(span);
      });

      el.passage.appendChild(fragment);
      if (el.passageTitle) el.passageTitle.textContent = passage.title;
      moveCursor(0);
    }

    function paintChar(index) {
      const span = el.passage.children[index];
      if (!span) return;
      const expected = passage.text[index];
      const typedCharacter = engine.typed[index];

      span.classList.toggle("correct", typedCharacter !== undefined && typedCharacter === expected);
      span.classList.toggle("incorrect", typedCharacter !== undefined && typedCharacter !== expected);
    }

    function updateProgress() {
      const total = passage.text.length || 1;
      const ratio = Math.min(1, engine.position / total);
      if (el.progressFill) el.progressFill.style.width = (ratio * 100).toFixed(1) + "%";
      if (el.progressText) {
        el.progressText.textContent = engine.position + " / " + passage.text.length;
      }
    }

    function updateLiveStats() {
      const stats = engine.getStats(Date.now());
      const remainingMs = started
        ? Math.max(0, duration * 1000 - stats.elapsedMs)
        : duration * 1000;

      if (el.wpm) el.wpm.textContent = started ? String(Math.round(stats.wpm)) : "0";
      if (el.accuracy) {
        const accuracy = engine.totalKeystrokes ? stats.accuracy : 100;
        el.accuracy.textContent = Math.round(accuracy) + "%";
        el.accuracy.classList.toggle("is-green", accuracy >= 95);
        el.accuracy.classList.toggle("is-red", accuracy < 90);
      }
      if (el.correct) el.correct.textContent = String(stats.correct);
      if (el.incorrect) el.incorrect.textContent = String(stats.incorrect);
      if (el.streak) el.streak.textContent = String(stats.currentStreak);
      if (el.time) {
        el.time.textContent = analytics.formatDuration(Math.ceil(remainingMs / 1000));
        el.time.classList.toggle("is-amber", started && remainingMs <= 10000);
      }

      updateProgress();
    }

    function setOverlayVisible(visible) {
      if (!el.overlay) return;
      el.overlay.classList.toggle("is-hidden", !visible);
    }

    function focusInput() {
      if (ended) return;
      if (el.input) el.input.focus({ preventScroll: true });
    }

    function stopTimer() {
      if (timerId) {
        global.clearInterval(timerId);
        timerId = null;
      }
    }

    function startSession() {
      if (started) return;
      started = true;
      engine.start(Date.now());
      setStatus("Live", "running");
      timerId = global.setInterval(function () {
        updateLiveStats();
        const stats = engine.getStats(Date.now());
        if (stats.elapsedMs >= duration * 1000) {
          finishSession("timeout");
        }
      }, 150);
    }

    function finishSession(reason) {
      if (ended) return;
      ended = true;
      stopTimer();

      const elapsedMs = engine.startedAt === null ? 0 : Date.now() - engine.startedAt;
      const result = engine.buildResult({
        durationLimitSec: duration,
        elapsedMs: elapsedMs,
        completed: reason === "completed",
        passageTitle: passage.title
      });

      setStatus(reason === "completed" ? "Passage complete" : "Time up", "done");
      if (el.input) el.input.blur();
      if (el.card) el.card.classList.remove("is-focused");

      try {
        const saved = storage.saveAttempt(result);
        storage.saveLastAttempt(saved);
      } catch (error) {
        console.warn("[TypeWise] Attempt not saved:", error);
        storage.saveLastAttempt(result);
        toast("Your result could not be saved to history.", "error");
      }

      global.setTimeout(function () {
        global.location.href = "results.html";
      }, 550);
    }

    function handleCharacter(character) {
      if (ended) return;
      if (!started) startSession();

      const result = engine.typeCharacter(character);
      if (result.status === "ignored" || result.status === "finished") return;

      paintChar(result.index);
      moveCursor(engine.position);
      updateLiveStats();

      if (result.status === "complete") {
        finishSession("completed");
      }
    }

    function handleBackspace() {
      if (ended || !started) return;
      const result = engine.backspace();
      if (result.status !== "deleted") return;

      const span = el.passage.children[result.index];
      if (span) {
        span.classList.remove("correct", "incorrect");
      }
      moveCursor(engine.position);
      paintChar(result.index);
      updateLiveStats();
    }

    function resetSession(withNewPassage) {
      stopTimer();
      started = false;
      ended = false;
      engine = new TypingEngine("");
      if (withNewPassage || !passage) pickPassage();
      engine.reset(passage.text);
      renderPassage();
      updateLiveStats();
      setStatus("Ready", "ready");
      setOverlayVisible(true);
      if (el.input) el.input.value = "";
      if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
      }
      if (el.card) el.card.classList.remove("is-focused");
      cursorIndex = 0;
    }

    function notifyPaste() {
      toast("Pasting is disabled during a typing test.", "error");
    }

    function onKeyDown(event) {
      if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "Backspace") {
        event.preventDefault();
        handleBackspace();
        return;
      }

      if (event.key === "Tab" || event.key === "Enter" || event.key === "Escape") return;

      if (event.key.length === 1) {
        event.preventDefault();
        handleCharacter(event.key);
      }
    }

    function onInput(event) {
      if (event.isComposing) return;
      const value = el.input.value;
      if (!value) return;

      if (event.inputType === "insertFromPaste" || event.inputType === "insertFromDrop") {
        el.input.value = "";
        notifyPaste();
        return;
      }

      el.input.value = "";
      Array.from(value).forEach(function (character) {
        if (character === "\n" || character === "\r") return;
        handleCharacter(character);
      });
    }

    function init() {
      pickPassage();
      resetSession(false);

      if (el.durationPicker) {
        el.durationPicker.addEventListener("click", function (event) {
          const button = event.target.closest(".seg-btn");
          if (!button) return;
          const seconds = Number(button.dataset.seconds);
          if (!seconds || seconds === duration) return;

          duration = seconds;
          el.durationPicker.querySelectorAll(".seg-btn").forEach(function (item) {
            item.classList.toggle("is-active", item === button);
            item.setAttribute("aria-pressed", item === button ? "true" : "false");
          });
          resetSession(false);
          toast("Test duration set to " + duration + " seconds.", "info");
        });
      }

      if (el.restart) {
        el.restart.addEventListener("click", function () {
          resetSession(false);
          toast("Session restarted. The timer starts with your first keystroke.", "info");
        });
      }

      if (el.newPassage) {
        el.newPassage.addEventListener("click", function () {
          resetSession(true);
          toast("New passage loaded.", "info");
        });
      }

      el.card.addEventListener("click", function (event) {
        if (event.target.closest("button, a")) return;
        focusInput();
      });

      if (el.overlay) {
        el.overlay.addEventListener("keydown", function (event) {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            focusInput();
          }
        });
      }

      if (el.input) {
        el.input.addEventListener("keydown", onKeyDown);
        el.input.addEventListener("input", onInput);
        el.input.addEventListener("paste", function (event) {
          event.preventDefault();
          notifyPaste();
        });
        el.input.addEventListener("beforeinput", function (event) {
          if (event.inputType === "insertFromPaste") {
            event.preventDefault();
            notifyPaste();
          }
        });
        el.input.addEventListener("focus", function () {
          setOverlayVisible(false);
          el.card.classList.add("is-focused");
        });
        el.input.addEventListener("blur", function () {
          el.card.classList.remove("is-focused");
          if (!ended) setOverlayVisible(true);
        });
      }

      document.addEventListener("paste", function (event) {
        if (!el.card.contains(event.target) && event.target !== el.input) return;
        event.preventDefault();
        notifyPaste();
      });

      // Let the student start typing anywhere on the page without
      // clicking the passage first (desktop convenience).
      document.addEventListener("keydown", function (event) {
        if (ended || event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.target === el.input) return;
        if (event.target.closest && event.target.closest("input, textarea, button, a, [contenteditable]")) return;
        if (event.key.length !== 1 && event.key !== "Backspace") return;
        focusInput();
        if (event.key === "Backspace") {
          event.preventDefault();
          handleBackspace();
        } else {
          event.preventDefault();
          handleCharacter(event.key);
        }
      });
    }

    init();
  }

  document.addEventListener("DOMContentLoaded", initPracticePage);

  global.TypeWiseTyping = {
    TypingEngine: TypingEngine,
    passages: PASSAGES
  };
})(window);
