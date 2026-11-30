/*
 * Test reporter that writes the results as a Markdown page (test/results.md):
 * a summary per area, the details of every failure, and the full list of tests.
 */
const path = require("node:path");

function errorText(error) {
  if (!error) return "";
  const inner = error.cause && typeof error.cause === "object" && error.cause.message ? error.cause : error;
  return String(inner.message || inner).trim();
}

function areaOf(test) {
  if (test.path.length > 0) return test.path[0];
  if (test.isSuite) return test.name;
  return test.file || "Other";
}

function labelOf(test) {
  if (test.isSuite && test.path.length === 0) return "setup before the tests";
  return [...test.path.slice(1), test.name].join(" › ");
}

module.exports = async function* markdownReporter(source) {
  const startedAt = new Date();
  const finished = [];
  let open = [];

  for await (const event of source) {
    if (event.type !== "test:pass" && event.type !== "test:fail") continue;
    const data = event.data;
    if (data.skip || data.todo) continue;
    const details = data.details || {};
    const entry = {
      name: data.name,
      nesting: data.nesting,
      file: data.file ? path.basename(data.file) : "",
      status: "passed",
      ms: details.duration_ms || 0,
      error: "",
      isSuite: details.type === "suite",
      path: [],
      claimedAt: undefined,
    };
    if (event.type === "test:fail") {
      const cancelled = details.error?.failureType === "cancelledByParent";
      entry.status = cancelled ? "not run" : "failed";
      entry.error = cancelled ? "" : errorText(details.error);
    }

    if (entry.isSuite) {
      for (const test of open) {
        if (test.nesting > entry.nesting && (test.claimedAt === undefined || test.claimedAt > entry.nesting)) {
          test.path.unshift(entry.name);
          test.claimedAt = entry.nesting;
        }
      }
      if (details.error?.failureType === "hookFailed") open.push(entry);
    } else {
      open.push(entry);
    }

    if (entry.nesting === 0) {
      finished.push(...open);
      open = [];
    }
  }
  finished.push(...open);

  const count = (tests, status) => tests.filter((t) => t.status === status).length;
  const failed = finished.filter((t) => t.status === "failed");
  const notRun = count(finished, "not run");
  const passed = count(finished, "passed");
  const seconds = ((Date.now() - startedAt.getTime()) / 1000).toFixed(1);
  const areas = new Map();
  for (const test of finished) {
    const area = areaOf(test);
    if (!areas.has(area)) areas.set(area, []);
    areas.get(area).push(test);
  }

  const lines = ["# VaultShare API test results", ""];
  lines.push(
    `Run on ${startedAt.toISOString().replace("T", " ").slice(0, 16)} UTC with Node.js ${process.version}, in ${seconds} s.`,
    "",
  );
  if (finished.length === 0) lines.push("**No tests ran.**", "");
  else if (failed.length === 0 && notRun === 0) lines.push(`**All ${passed} tests passed.** ✅`, "");
  else {
    const parts = [`${passed} passed`, `${failed.length} failed`];
    if (notRun > 0) parts.push(`${notRun} didn't run because their setup failed`);
    lines.push(`**${parts.join(", ")}.** ❌`, "");
  }

  lines.push("## Summary", "", "| Area | Passed | Failed | Not run |", "| --- | ---: | ---: | ---: |");
  for (const [area, tests] of areas) {
    lines.push(`| ${area} | ${count(tests, "passed")} | ${count(tests, "failed")} | ${count(tests, "not run")} |`);
  }
  lines.push(`| **Total** | **${passed}** | **${failed.length}** | **${notRun}** |`, "");

  if (failed.length > 0) {
    lines.push("## Failures", "");
    for (const test of failed) {
      lines.push(`### ❌ ${areaOf(test)} › ${labelOf(test)}`, "", "```", test.error || "(no details)", "```", "");
    }
  }

  lines.push("## All tests", "");
  for (const [area, tests] of areas) {
    lines.push(`### ${area}`, "");
    for (const test of tests) {
      const icon = { passed: "✅", failed: "❌", "not run": "⚪" }[test.status];
      lines.push(`- ${icon} ${labelOf(test)} _(${Math.round(test.ms)} ms)_`);
    }
    lines.push("");
  }

  yield lines.join("\n");
};
