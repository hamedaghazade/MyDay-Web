/**
 * Build the canonical Firestore ID for one recurring-task occurrence.
 * @param {string} taskId
 * @param {string} occurrenceDateKey Gregorian YYYY-MM-DD date for this occurrence.
 */
export function createTaskCompletionId(taskId, occurrenceDateKey) {
  // Firestore document IDs are opaque; underscores are valid, slashes are not.
  if (!taskId || taskId.includes("/")) throw new Error("شناسه کار معتبر نیست.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(occurrenceDateKey)) {
    throw new Error("تاریخ وقوع باید به قالب YYYY-MM-DD باشد.");
  }
  const [year, month, day] = occurrenceDateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error("تاریخ وقوع معتبر نیست.");
  }
  return `${taskId}_${occurrenceDateKey}`;
}
