// The discovery log: the run's own journal, written as the survey finds
// things. The HUD shows the newest entries; the win screen counts them.
// Every entry carries the mission clock, so the log reads as a timeline.

export const LOG_KINDS = {
  system: 'SYS',
  scan: 'SCAN',
  survey: 'SURVEY',
  anomaly: 'FIND',
  warn: 'WARN',
};

/** An empty log. */
export function createLog() {
  return { entries: [] };
}

/** Add one line. `kind` is one of LOG_KINDS' keys. */
export function addLog(log, missionSeconds, text, kind = 'system') {
  const stamp = formatClock(missionSeconds);
  log.entries.push({ stamp, text, kind });
  if (log.entries.length > 40) log.entries.shift();
}

/** The newest N entries, for the HUD panel. */
export function recentLog(log, count = 5) {
  return log.entries.slice(-count);
}

/** "T+04:37" — the mission clock as the log prints it. */
export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `T+${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
