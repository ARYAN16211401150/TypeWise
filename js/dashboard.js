/* ============================================================
   TypeWise – analytics dashboard
   ------------------------------------------------------------
   Every number and chart is derived from the signed-in user's
   saved attempts. No sample or hardcoded history is used.
   ============================================================ */

(function (global) {
  "use strict";

  function initDashboard() {
    const page = document.getElementById("dashboardPage");
    if (!page) return;

    const auth = global.TypeWiseAuth;
    const storage = global.TypeWiseStorage;
    const analytics = global.TypeWiseAnalytics;

    if (!auth || !storage || !analytics) return;

    const user = auth.getCurrentUser();
    if (!user) {
      global.location.replace("login.html?next=dashboard.html");
      return;
    }

    const attempts = storage.getAttempts();
    const stats = analytics.getStats(attempts);
    const charts = {};

    /* ---------- Header ---------- */

    const nameNode = document.getElementById("dashUserName");
    if (nameNode) nameNode.textContent = String(user.name || "Student").split(" ")[0];

    const dateNode = document.getElementById("dashDate");
    if (dateNode) {
      dateNode.textContent = new Date().toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric"
      });
    }

    /* ---------- Overview ---------- */

    function setText(id, value) {
      const node = document.getElementById(id);
      if (node) node.textContent = value;
    }

    setText("overviewAvgWpm", stats.total ? String(Math.round(stats.avgWpm)) : "0");
    setText("overviewAvgAccuracy", stats.total ? Math.round(stats.avgAccuracy) + "%" : "0%");
    setText("overviewBestWpm", stats.total ? String(Math.round(stats.bestWpm)) : "0");
    setText("overviewTotalTests", String(stats.total));

    setText("avgWpmNote", stats.total
      ? "Across " + stats.total + " saved test" + (stats.total === 1 ? "" : "s")
      : "No completed tests yet");
    setText("avgAccuracyNote", stats.total
      ? "Best accuracy " + analytics.formatPercent(stats.bestAccuracy)
      : "Finish a test to unlock");
    setText("bestWpmNote", stats.total
      ? "Longest streak " + stats.bestStreak + " chars"
      : "Your personal record");
    setText("totalTestsNote", stats.total
      ? analytics.formatDuration(stats.totalSeconds) + " total practice time"
      : "Start your first session");

    const emptyState = document.getElementById("dashEmpty");
    const chartsSection = document.getElementById("chartsSection");
    const lowerSection = document.getElementById("dashLower");
    const hasAttempts = attempts.length > 0;

    if (emptyState) emptyState.hidden = hasAttempts;
    if (chartsSection) chartsSection.hidden = !hasAttempts;
    if (lowerSection) lowerSection.hidden = !hasAttempts;

    if (!hasAttempts) return;

    /* ---------- Chart helpers ---------- */

    const chartLibReady = typeof global.Chart !== "undefined";

    if (chartLibReady) {
      global.Chart.defaults.color = "#94a3b8";
      global.Chart.defaults.font.family =
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      global.Chart.defaults.font.size = 11;
    }

    function chartFallback(canvas, message) {
      if (!canvas || !canvas.parentElement) return;
      canvas.parentElement.innerHTML = '<div class="chart-fallback">' + message + "</div>";
    }

    function baseOptions(unit) {
      return {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 600 },
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "rgba(15, 26, 47, 0.97)",
            borderColor: "rgba(148, 163, 184, 0.25)",
            borderWidth: 1,
            padding: 10,
            displayColors: false,
            titleColor: "#e2e8f0",
            bodyColor: "#cbd5e1",
            callbacks: {
              label: function (context) {
                return " " + context.parsed.y + " " + unit;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: { color: "#64748b", maxRotation: 0, autoSkipPadding: 12 }
          },
          y: {
            beginAtZero: true,
            grid: { color: "rgba(148, 163, 184, 0.08)" },
            border: { display: false },
            ticks: { color: "#64748b", padding: 6 }
          }
        }
      };
    }

    function lineChart(canvasId, progression, key, color, fillColor, unit, suffix) {
      const canvas = document.getElementById(canvasId);
      if (!canvas) return;

      if (!chartLibReady) {
        chartFallback(canvas, "Chart.js could not load. Connect to the internet and refresh to see this chart.");
        return;
      }

      if (charts[canvasId]) charts[canvasId].destroy();

      const options = baseOptions(unit);
      options.plugins.tooltip.callbacks.afterLabel = function (context) {
        const point = progression[context.dataIndex];
        return point ? point.date : "";
      };
      options.scales.y.ticks.callback = function (value) {
        return value + (suffix || "");
      };
      if (key === "accuracy") {
        options.scales.y.min = 0;
        options.scales.y.max = 100;
        options.scales.y.ticks.stepSize = 25;
      }

      charts[canvasId] = new global.Chart(canvas.getContext("2d"), {
        type: "line",
        data: {
          labels: progression.map(function (point) { return point.label; }),
          datasets: [{
            label: unit,
            data: progression.map(function (point) { return point[key]; }),
            borderColor: color,
            backgroundColor: fillColor,
            fill: true,
            tension: 0.35,
            borderWidth: 2,
            pointRadius: 3.5,
            pointHoverRadius: 6,
            pointBackgroundColor: "#0b1224",
            pointBorderColor: color,
            pointBorderWidth: 2
          }]
        },
        options: options
      });
    }

    const progression = analytics.getProgression(attempts, 15);

    lineChart("wpmChart", progression, "wpm", "#818cf8", "rgba(99, 102, 241, 0.16)", "WPM", "");
    lineChart("accuracyChart", progression, "accuracy", "#34d399", "rgba(52, 211, 153, 0.12)", "%", "%");

    /* ---------- Mistyped letters ---------- */

    const errorChart = document.getElementById("errorChart");
    const frequency = analytics.aggregateErrors(attempts).slice(0, 10);

    if (errorChart) {
      if (!frequency.length) {
        chartFallback(errorChart, "No letter errors recorded yet. Clean runs so far — keep it up.");
      } else if (!chartLibReady) {
        chartFallback(errorChart, "Chart.js could not load. Connect to the internet and refresh to see this chart.");
      } else {
        if (charts.errorChart) charts.errorChart.destroy();
        const errorOptions = baseOptions("errors");
        errorOptions.scales.y.ticks.precision = 0;
        errorOptions.scales.x.grid.display = false;

        charts.errorChart = new global.Chart(errorChart.getContext("2d"), {
          type: "bar",
          data: {
            labels: frequency.map(function (entry) { return entry.letter.toUpperCase(); }),
            datasets: [{
              label: "Errors",
              data: frequency.map(function (entry) { return entry.count; }),
              backgroundColor: "rgba(251, 113, 133, 0.55)",
              hoverBackgroundColor: "rgba(251, 113, 133, 0.85)",
              borderRadius: 6,
              maxBarThickness: 38
            }]
          },
          options: errorOptions
        });
      }
    }

    /* ---------- Attempt history ---------- */

    const historyBody = document.getElementById("historyBody");
    const historyCount = document.getElementById("historyCount");
    const newestFirst = attempts.slice().reverse();
    const visible = newestFirst.slice(0, 20);

    if (historyCount) {
      historyCount.textContent = visible.length < newestFirst.length
        ? "Latest " + visible.length + " of " + newestFirst.length + " attempts"
        : newestFirst.length + " attempt" + (newestFirst.length === 1 ? "" : "s");
    }

    if (historyBody) {
      historyBody.innerHTML = "";
      newestFirst.forEach(function (attempt, index) {
        if (index >= 20) return;

        const row = document.createElement("tr");

        const dateCell = document.createElement("td");
        const dateText = document.createElement("span");
        dateText.textContent = analytics.formatDate(attempt.createdAt);
        dateCell.appendChild(dateText);
        const number = document.createElement("span");
        number.className = "cell-muted";
        number.textContent = "  #" + (attempts.length - index);
        dateCell.appendChild(number);

        const wpmCell = document.createElement("td");
        wpmCell.className = "cell-strong";
        wpmCell.textContent = Math.round(Number(attempt.wpm) || 0) + " WPM";

        const accuracyCell = document.createElement("td");
        const accuracyPill = document.createElement("span");
        const accuracy = Number(attempt.accuracy) || 0;
        accuracyPill.className = "pill " +
          (accuracy >= 95 ? "pill--good" : accuracy >= 90 ? "" : "pill--warn");
        accuracyPill.textContent = analytics.formatPercent(accuracy);
        accuracyCell.appendChild(accuracyPill);

        const streakCell = document.createElement("td");
        streakCell.className = "cell-strong";
        streakCell.textContent = String(Number(attempt.longestStreak) || 0);

        const durationCell = document.createElement("td");
        durationCell.className = "cell-muted";
        durationCell.textContent = analytics.formatDuration(attempt.durationSec);

        row.appendChild(dateCell);
        row.appendChild(wpmCell);
        row.appendChild(accuracyCell);
        row.appendChild(streakCell);
        row.appendChild(durationCell);
        historyBody.appendChild(row);
      });
    }

    /* ---------- Recommendations ---------- */

    const list = document.getElementById("recommendationList");
    if (list) {
      list.innerHTML = "";
      analytics.buildRecommendations(attempts).forEach(function (recommendation) {
        const item = document.createElement("div");
        item.className = "recommendation";
        item.dataset.tone = recommendation.tone || "info";

        const mark = document.createElement("span");
        mark.className = "rec-mark";

        const copy = document.createElement("div");
        const title = document.createElement("h3");
        title.textContent = recommendation.title;
        const body = document.createElement("p");
        body.textContent = recommendation.body;
        copy.appendChild(title);
        copy.appendChild(body);

        item.appendChild(mark);
        item.appendChild(copy);
        list.appendChild(item);
      });
    }
  }

  document.addEventListener("DOMContentLoaded", initDashboard);

  global.TypeWiseDashboard = { init: initDashboard };
})(window);
