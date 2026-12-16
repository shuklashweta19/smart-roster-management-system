/**
 * Normalizes UI messages generated from stored records or backend summaries
 * into natural singular/plural wording without altering underlying scheduler logic.
 */
export function formatHumanText(input: string | null | undefined): string {
  if (!input) return "";

  return input
    // Singular / plural fixes for "(s)" patterns
    .replace(/\b(\d+)\s+([a-z]+)\s+assignment\(s\)/gi, (_, n: string, adj: string) =>
      `${n} ${adj} ${Number(n) === 1 ? "assignment" : "assignments"}`
    )
    .replace(/\b(\d+)\s+preferred off\(s\)/gi, (_, n: string) =>
      `${n} ${Number(n) === 1 ? "preferred day off" : "preferred days off"}`
    )
    .replace(/\b(\d+)\s+request\(s\)/gi, (_, n: string) =>
      `${n} ${Number(n) === 1 ? "request" : "requests"}`
    )
    .replace(/\b(\d+)\s+([a-z-]+)\(s\)/gi, (_, n: string, word: string) =>
      `${n} ${Number(n) === 1 ? word : `${word}s`}`
    )
    .replace(/\bbackup\(s\)/gi, "backups")
    .replace(/\bOff Day\(s\)/g, "Off Days")
    // Grammar fixes for "1 flagged issues" vs "2 flagged issue"
    .replace(/\b1\s+flagged issues\b/gi, "1 flagged issue")
    .replace(/\b(0|[2-9]|\d{2,})\s+flagged issue\b/gi, "$1 flagged issues")
    // Plain words for stored status codes inside history logs
    .replace(/\bstatus\s+WO\b/g, "status Day off")
    .replace(/\bstatus\s+CO\b/g, "status Comp-off")
    .replace(/\bstatus\s+W\b/g, "status Working")
    .replace(/\bstatus\s+L\b/g, "status Leave")
    .replace(/\bstatus\s+H\b/g, "status Holiday");
}
