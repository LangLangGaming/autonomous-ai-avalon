export function log(level, message, context = {}) {
  const entry = { level, message, timestamp: new Date().toISOString(), ...context }
  console.log(JSON.stringify(entry))
}
