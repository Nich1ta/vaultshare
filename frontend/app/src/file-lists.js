/*
 * Narrowing by date and sorting, for files and folders. Names are encrypted, so
 * the server can't sort them: both happen here, on the decrypted lists. The
 * date is the day an item was added, counted in the user's own time zone.
 */
export const PERIODS = [
  { value: "", label: "Any time" },
  { value: "7d", label: "Last 7 days", days: 7 },
  { value: "30d", label: "Last 30 days", days: 30 },
  { value: "year", label: "This year" },
];

export const DEFAULT_SORT = "oldest";

export const SORTS = [
  { value: "name", label: "Name (A to Z)" },
  { value: "name-desc", label: "Name (Z to A)" },
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "largest", label: "Largest first" },
  { value: "smallest", label: "Smallest first" },
];

const names = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const byName = (a, b) => names.compare(a.name, b.name);
const byDate = (a, b) => new Date(a.createdAt) - new Date(b.createdAt);
const bySize = (a, b) => Number(a.size ?? 0) - Number(b.size ?? 0);

const COMPARE = {
  name: byName,
  "name-desc": (a, b) => byName(b, a),
  newest: (a, b) => byDate(b, a),
  oldest: byDate,
  largest: (a, b) => bySize(b, a),
  smallest: bySize,
};

export function findPeriod(value) {
  return PERIODS.find((period) => period.value === value) ?? PERIODS[0];
}

export function inPeriod(item, value, today = new Date()) {
  const { days } = findPeriod(value);
  const added = new Date(item.createdAt);
  if (days) return added >= new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1);
  if (value === "year") return added.getFullYear() === today.getFullYear();
  return true;
}

export function isSort(value) {
  return SORTS.some((sort) => sort.value === value);
}

export function sortItems(items, sort) {
  const compare = COMPARE[isSort(sort) ? sort : DEFAULT_SORT];
  return [...items].sort((a, b) => compare(a, b) || byName(a, b));
}
