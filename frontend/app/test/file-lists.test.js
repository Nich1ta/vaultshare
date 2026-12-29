/*
 * Tests for the date filter and the sorting of files and folders.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_SORT, findPeriod, inPeriod, isSort, sortItems, SORTS } from "../src/file-lists.js";

const today = new Date(2026, 11, 29, 18, 30);
const added = (...date) => ({ createdAt: new Date(...date).toISOString() });
const order = (items, sort) => sortItems(items, sort).map((item) => item.name);

describe("Search by date", () => {
  it("the last 7 days are today and the 6 days before it, from midnight", () => {
    assert.equal(inPeriod(added(2026, 11, 29, 9), "7d", today), true);
    assert.equal(inPeriod(added(2026, 11, 23, 0, 0), "7d", today), true);
    assert.equal(inPeriod(added(2026, 11, 22, 23, 59), "7d", today), false);
  });

  it("the last 30 days can start in another month or year", () => {
    assert.equal(inPeriod(added(2026, 10, 30), "30d", today), true);
    assert.equal(inPeriod(added(2026, 10, 29, 23, 59), "30d", today), false);
    assert.equal(inPeriod(added(2026, 11, 20), "30d", new Date(2027, 0, 5)), true);
  });

  it("this year starts on 1 January", () => {
    assert.equal(inPeriod(added(2026, 0, 1), "year", today), true);
    assert.equal(inPeriod(added(2025, 11, 31, 23, 59), "year", today), false);
  });

  it("any time, or a value that isn't in the list, keeps everything", () => {
    assert.equal(inPeriod(added(2001, 0, 1), "", today), true);
    assert.equal(inPeriod(added(2001, 0, 1), "tomorrow", today), true);
    assert.equal(findPeriod("tomorrow").value, "");
    assert.equal(findPeriod(null).value, "");
  });
});

describe("Sorting", () => {
  const files = [
    { name: "photo 10.jpg", size: "300", createdAt: "2026-12-01T10:00:00Z" },
    { name: "Photo 2.jpg", size: "2000", createdAt: "2026-12-03T10:00:00Z" },
    { name: "archive.zip", size: "300", createdAt: "2026-12-02T10:00:00Z" },
  ];

  it("by name ignores capital letters and reads numbers as numbers", () => {
    assert.deepEqual(order(files, "name"), ["archive.zip", "Photo 2.jpg", "photo 10.jpg"]);
    assert.deepEqual(order(files, "name-desc"), ["photo 10.jpg", "Photo 2.jpg", "archive.zip"]);
  });

  it("by date", () => {
    assert.deepEqual(order(files, "newest"), ["Photo 2.jpg", "archive.zip", "photo 10.jpg"]);
    assert.deepEqual(order(files, "oldest"), ["photo 10.jpg", "archive.zip", "Photo 2.jpg"]);
  });

  it("by size compares numbers, and equal sizes go by name", () => {
    assert.deepEqual(order(files, "largest"), ["Photo 2.jpg", "archive.zip", "photo 10.jpg"]);
    assert.deepEqual(order(files, "smallest"), ["archive.zip", "photo 10.jpg", "Photo 2.jpg"]);
  });

  it("folders have no size, so sorting by size puts them in name order", () => {
    const folders = files.map(({ name, createdAt }) => ({ name, createdAt }));
    assert.deepEqual(order(folders, "largest"), order(folders, "name"));
    assert.deepEqual(order(folders, "smallest"), order(folders, "name"));
  });

  it("doesn't change the list it receives, and an unknown order becomes the default one", () => {
    const before = files.map((file) => file.name);
    assert.deepEqual(order(files, "colour"), order(files, DEFAULT_SORT));
    assert.deepEqual(files.map((file) => file.name), before);
    assert.equal(SORTS.every((sort) => isSort(sort.value)), true);
    assert.equal(isSort(null), false);
  });
});
