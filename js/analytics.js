/* ============================================================
   TypeWise – analytics engine & results page
   ------------------------------------------------------------
   Pure calculation helpers plus the results renderer. Nothing in
   here reads or writes storage directly (the results page receives
   the attempt from storage.js), which keeps the maths reusable if
   the data layer moves to Supabase.
   ============================================================ */

(function (global) {
  "use strict";

  const LETTER_PATTERN = /^[a-z]$/i;

  const LETTER_PRACTICE = {
    a: "balance, manage, data",
    b: "build, number, table",
    c: "accuracy, code, practice",
    d: "dashboard, speed, word",
    e: "speed, letter, practice",
    f: "focus, effort, profile",
    g: "typing, target, progress",
    h: "rhythm, short, history",
    i: "timing, precision, skill",
    j: "object, project, adjust",
    k: "keyboard, streak, backspace",
    l: "letter, fluent, result",
    m: "momentum, summary, improve",
    n: "strength, finish, minute",
    o: "coach, focus, progress",
    p: "practice, speed, accuracy",
    q: "quick, require, sequence",
    r: "rhythm, correct, error",
    s: "session, speed, streak",
    t: "typing, target, attempt",
    u: "accuracy, result, build",
    v: "improve, active, effort",
    w: "words, speed, keyboard",
    x: "exact, context, expand",
    y: "typing, daily, steady",
    z: "analyze, precision, quiz"
  };

  /* ---------- Core formulas ---------- */

  function calculateWPM(correctKeystrokes, elapsedMs) {
    const minutes = Number(elapsedMs) / 60000;
    if (!minutes || minutes <= 0) return 0;
    return Number(correctKeystrokes) / 5 / minutes;
  }

  function calculateAccuracy(correctKeystrokes, totalKeystrokes) {
    const total = Number(totalKeystrokes);
    if (!total || total <= 0) return 100;
    return (Number(correctKeystrokes) / total) * 100;
  }

  function round(value, decimals) {
    const factor = Math.pow(10, decimals == null ? 0 : decimals);
    return Math.round(Number(value) * factor) / factor;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function formatPercent(value) {
    return round(value, 1).toFixed(1) + "%";
  }

  function formatDuration(totalSeconds) {
    const seconds = Math.max(0, Math.round(Number(totalSeconds) || 0));
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return minutes + ":" + String(rest).padStart(2, "0");
  }

  function formatDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  }

  /* ---------- Error grouping ---------- */

  /**
   * Groups errors by expected character, ignoring spaces, punctuation and
   * digits. Uppercase and lowercase are treated as the same letter.
   * Returns [{letter, count, confusions: {actual: count}}] sorted by count.
   */
  function getErrorFrequency(errors) {
    const grouped = new Map();

    (errors || []).forEach(function (error) {
      const expected = String(error && error.expected != null ? error.expected : "");
      if (!LETTER_PATTERN.test(expected)) return;

      const letter = expected.toLowerCase();
      const entry = grouped.get(letter) || { letter: letter, count: 0, confusions: {} };
      entry.count += 1;

      const actualRaw = error.actual == null ? "" : String(error.actual);
      const actual = actualRaw === " " ? "space" : actualRaw.toLowerCase() || "unknown";
      entry.confusions[actual] = (entry.confusions[actual] || 0) + 1;

      grouped.set(letter, entry);
    });

    return Array.from(grouped.values()).sort(function (a, b) {
      return b.count - a.count || a.letter.localeCompare(b.letter);
    });
  }

  function aggregateErrors(attempts) {
    const all = [];
    (attempts || []).forEach(function (attempt) {
      (attempt.errors || []).forEach(function (error) {
        all.push(error);
      });
    });
    return getErrorFrequency(all);
  }

  /* ---------- Aggregates ---------- */

  function getStats(attempts) {
    const list = attempts || [];
    const total = list.length;

    if (!total) {
      return {
        total: 0,
        avgWpm: 0,
        avgAccuracy: 0,
        bestWpm: 0,
        bestAccuracy: 0,
        avgStreak: 0,
        bestStreak: 0,
        totalSeconds: 0
      };
    }

    const sums = list.reduce(function (acc, attempt) {
      acc.wpm += Number(attempt.wpm) || 0;
      acc.accuracy += Number(attempt.accuracy) || 0;
      acc.streak += Number(attempt.longestStreak) || 0;
      acc.seconds += Number(attempt.durationSec) || 0;
      acc.bestWpm = Math.max(acc.bestWpm, Number(attempt.wpm) || 0);
      acc.bestAccuracy = Math.max(acc.bestAccuracy, Number(attempt.accuracy) || 0);
      acc.bestStreak = Math.max(acc.bestStreak, Number(attempt.longestStreak) || 0);
      return acc;
    }, { wpm: 0, accuracy: 0, streak: 0, seconds: 0, bestWpm: 0, bestAccuracy: 0, bestStreak: 0 });

    return {
      total: total,
      avgWpm: round(sums.wpm / total, 1),
      avgAccuracy: round(sums.accuracy / total, 1),
      bestWpm: round(sums.bestWpm, 1),
      bestAccuracy: round(sums.bestAccuracy, 1),
      avgStreak: round(sums.streak / total, 1),
      bestStreak: sums.bestStreak,
      totalSeconds: sums.seconds
    };
  }

  function getProgression(attempts, limit) {
    const max = limit || 15;
    const list = attempts || [];
    const slice = list.slice(Math.max(0, list.length - max));
    const offset = list.length - slice.length;

    return slice.map(function (attempt, index) {
      return {
        label: "#" + (offset + index + 1),
        date: formatDate(attempt.createdAt),
        wpm: round(attempt.wpm, 1),
        accuracy: round(attempt.accuracy, 1)
      };
    });
  }

  /* ---------- Recommendations ---------- */

  function getTrend(attempts) {
    if (!attempts || attempts.length < 4) return null;
    const half = Math.floor(attempts.length / 2);
    const earlier = attempts.slice(0, half);
    const recent = attempts.slice(attempts.length - half);

    function average(list, key) {
      return list.reduce(function (sum, item) {
        return sum + (Number(item[key]) || 0);
      }, 0) / list.length;
    }

    return {
      wpmDelta: round(average(recent, "wpm") - average(earlier, "wpm"), 1),
      accuracyDelta: round(average(recent, "accuracy") - average(earlier, "accuracy"), 1)
    };
  }

  function letterPracticeHint(letter) {
    return LETTER_PRACTICE[letter] || "short words containing “" + letter.toUpperCase() + "”";
  }

  function buildRecommendations(attempts) {
    const list = attempts || [];
    if (!list.length) {
      return [{
        tone: "info",
        title: "Start with one 60-second test",
        body: "Your coaching plan appears after your first completed attempt. TypeWise uses your own speed, accuracy and error data — no sample results."
      }];
    }

    const stats = getStats(list);
    const frequent = aggregateErrors(list);
    const recommendations = [];

    if (stats.avgAccuracy < 90) {
      recommendations.push({
        tone: "warn",
        title: "Slow down to speed up",
        body: "Your average accuracy is " + formatPercent(stats.avgAccuracy) +
          ". Drop your pace by about 15% until you hold 95% accuracy — clean keystrokes build speed faster than rushing."
      });
    } else if (stats.avgAccuracy < 95) {
      recommendations.push({
        tone: "info",
        title: "Close the accuracy gap",
        body: "You are averaging " + formatPercent(stats.avgAccuracy) +
          " accuracy. Aim for 95%+ on your next three tests and only then push for a higher WPM."
      });
    }

    if (frequent.length) {
      const letters = frequent.slice(0, 3).map(function (entry) {
        return entry.letter.toUpperCase();
      });
      recommendations.push({
        tone: "warn",
        title: "Drill your weak letters",
        body: "You most often miss " + letters.join(", ") + ". Practice these words slowly: " +
          frequent.slice(0, 2).map(function (entry) {
            return letterPracticeHint(entry.letter);
          }).join("; ") + "."
      });
    }

    if (stats.avgStreak < 25) {
      recommendations.push({
        tone: "info",
        title: "Build consistency with shorter passages",
        body: "Your average mistake-free streak is " + Math.round(stats.avgStreak) +
          " characters. Use short 30-second runs to bank clean streaks before moving back to 120 seconds."
      });
    }

    const trend = getTrend(list);
    if (trend && trend.wpmDelta > 2 && trend.accuracyDelta < -1) {
      recommendations.push({
        tone: "warn",
        title: "Speed is outrunning precision",
        body: "Your WPM is trending up by " + trend.wpmDelta.toFixed(1) +
          " but accuracy dropped " + Math.abs(trend.accuracyDelta).toFixed(1) +
          " points. Spend a session focusing on accuracy only — the speed will follow."
      });
    }

    if (stats.avgAccuracy >= 96 && stats.avgWpm < 45) {
      recommendations.push({
        tone: "info",
        title: "Add controlled speed drills",
        body: "Your accuracy is excellent at " + formatPercent(stats.avgAccuracy) +
          ". Try a 60-second test at roughly 10% above your current pace to expand your comfortable speed."
      });
    }

    if (!recommendations.length) {
      recommendations.push({
        tone: "good",
        title: "You are in a strong rhythm",
        body: "Accuracy is at " + formatPercent(stats.avgAccuracy) + " and your best run is " +
          Math.round(stats.bestWpm) + " WPM. Keep mixing 30, 60 and 120-second tests to stay sharp."
      });
    }

    return recommendations.slice(0, 4);
  }

  /* ---------- Results feedback ---------- */

  function getFeedback(attempt) {
    const accuracy = Number(attempt.accuracy) || 0;
    const wpm = Number(attempt.wpm) || 0;
    const streak = Number(attempt.longestStreak) || 0;
    const errors = getErrorFrequency(attempt.errors);
    let tone = "info";
    let verdict = "Solid session — keep building.";

    if (accuracy >= 98) {
      tone = "good";
      verdict = "Precision mode: " + formatPercent(accuracy) + " accuracy.";
    } else if (accuracy >= 95) {
      tone = "good";
      verdict = "Strong, controlled typing.";
    } else if (accuracy >= 90) {
      tone = "info";
      verdict = "Good pace with room for cleaner keystrokes.";
    } else {
      tone = "warn";
      verdict = "Accuracy needs attention before speed.";
    }

    let body = "You typed " + Math.round(wpm) + " WPM at " + formatPercent(accuracy) +
      " accuracy, with a longest mistake-free streak of " + streak + " characters.";

    if (attempt.completed === false) {
      body += " The timer expired before you reached the end of the passage.";
    } else {
      body += " You finished the full passage.";
    }

    const tips = [];

    if (errors.length) {
      const top = errors.slice(0, 2).map(function (entry) {
        return entry.letter.toUpperCase();
      });
      tips.push("Slow down on " + top.join(" and ") + " — these letters caused most of your errors.");
    } else {
      tips.push("No letter-level mistakes logged. Increase the difficulty with a longer passage.");
    }

    if (accuracy < 95) {
      tips.push("Target 95% accuracy before pushing your speed; missed keystrokes cost more time than they save.");
    } else {
      tips.push("Accuracy is solid — try a 120-second test to see how your precision holds over longer runs.");
    }

    if (streak < 25) {
      tips.push("Aim for a 25+ character mistake-free streak in your next session.");
    } else {
      tips.push("Your streak shows strong focus. Keep the same rhythm while increasing pace slightly.");
    }

    return { tone: tone, verdict: verdict, body: body, tips: tips.slice(0, 3) };
  }

  /* ---------- Results page rendering ---------- */

  function setText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
  }

  function renderMistakes(errors) {
    const container = document.getElementById("resMistakes");
    if (!container) return;
    container.innerHTML = "";

    const note = document.getElementById("resErrorsNote");
    if (note) {
      note.textContent = errors.length
        ? errors.length + " letter" + (errors.length === 1 ? "" : "s") + " to review"
        : "No letter errors";
    }

    if (!errors.length) {
      const empty = document.createElement("div");
      empty.className = "mistake-empty";
      empty.textContent = "No letter-level errors in this attempt. Clean run!";
      container.appendChild(empty);
      return;
    }

    const max = errors[0].count;
    errors.slice(0, 6).forEach(function (entry) {
      const row = document.createElement("div");
      row.className = "mistake-row";

      const letter = document.createElement("span");
      letter.className = "mistake-letter";
      letter.textContent = entry.letter;

      const bar = document.createElement("div");
      bar.className = "mistake-bar";
      const fill = document.createElement("span");
      fill.style.width = clamp((entry.count / max) * 100, 8, 100) + "%";
      bar.appendChild(fill);

      const meta = document.createElement("span");
      meta.className = "mistake-meta";
      meta.textContent = entry.count + (entry.count === 1 ? " miss" : " misses");

      row.appendChild(letter);
      row.appendChild(bar);
      row.appendChild(meta);
      container.appendChild(row);
    });
  }

  function renderResults() {
    const page = document.getElementById("resultsPage");
    if (!page) return;

    const auth = global.TypeWiseAuth;
    const storage = global.TypeWiseStorage;
    const user = auth ? auth.getCurrentUser() : null;

    if (!auth || !storage || !user) {
      global.location.replace("login.html?next=results.html");
      return;
    }

    const lastAttempt = storage.getLastAttempt();
    // Never show another account's attempt handed over through sessionStorage.
    const attempt = lastAttempt && (!lastAttempt.userId || lastAttempt.userId === user.id)
      ? lastAttempt
      : null;
    const content = document.getElementById("resultsContent");
    const empty = document.getElementById("resultsEmpty");
    const badge = document.getElementById("resBadge");

    if (!attempt) {
      if (empty) empty.hidden = false;
      if (content) content.hidden = true;
      if (badge) badge.hidden = true;
      return;
    }

    if (empty) empty.hidden = true;
    if (content) content.hidden = false;
    if (badge) badge.hidden = false;

    const wpm = Math.round(Number(attempt.wpm) || 0);
    const accuracy = Number(attempt.accuracy) || 0;
    const correct = Number(attempt.correct) || 0;
    const incorrect = Number(attempt.incorrect) || 0;
    const streak = Number(attempt.longestStreak) || 0;
    const errors = getErrorFrequency(attempt.errors || []);
    const feedback = getFeedback(attempt);

    setText("resWpm", String(wpm));
    setText("resAccuracy", formatPercent(accuracy));
    setText("resCorrect", String(correct));
    setText("resIncorrect", String(incorrect));
    setText("resStreak", String(streak));
    setText("resDuration", formatDuration(attempt.durationSec));
    setText("resLimit", (attempt.durationLimitSec || Math.round(attempt.durationSec || 0)) + "s");
    setText("resMeta", (attempt.passageTitle || "Practice passage") +
      " · " + (attempt.durationLimitSec || Math.round(attempt.durationSec || 0)) + "s test");
    setText("resDate", formatDate(attempt.createdAt));

    if (badge) {
      const timedOut = attempt.completed === false;
      badge.textContent = timedOut ? "Timer expired" : "Passage complete";
      badge.className = "badge " + (timedOut ? "badge-amber" : "badge-green");
    }

    const accuracyNode = document.getElementById("resAccuracy");
    if (accuracyNode) {
      accuracyNode.classList.toggle("is-green", accuracy >= 95);
      accuracyNode.classList.toggle("is-red", accuracy < 85);
    }

    setText("resVerdict", feedback.verdict);
    setText("resFeedback", feedback.body);

    const verdictNode = document.getElementById("resVerdict");
    if (verdictNode) verdictNode.dataset.tone = feedback.tone;

    const tipsList = document.getElementById("resTips");
    if (tipsList) {
      tipsList.innerHTML = "";
      feedback.tips.forEach(function (tip) {
        const item = document.createElement("li");
        item.textContent = tip;
        tipsList.appendChild(item);
      });
    }

    renderMistakes(errors);
  }

  document.addEventListener("DOMContentLoaded", renderResults);

  global.TypeWiseAnalytics = {
    calculateWPM: calculateWPM,
    calculateAccuracy: calculateAccuracy,
    round: round,
    formatPercent: formatPercent,
    formatDuration: formatDuration,
    formatDate: formatDate,
    getErrorFrequency: getErrorFrequency,
    aggregateErrors: aggregateErrors,
    getStats: getStats,
    getProgression: getProgression,
    getTrend: getTrend,
    buildRecommendations: buildRecommendations,
    getFeedback: getFeedback,
    renderResults: renderResults
  };
})(window);
