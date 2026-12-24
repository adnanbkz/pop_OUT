/** Processor time in seconds, from what `ps -o time=` says: "0:01.52" or "1:02:03", one line per program. */
export const processorSeconds = (ps: string): number => ps.split('\n').filter((line) => line.trim())
  .reduce((all, line) => all + line.trim().split(':').reduce((time, part) => time * 60 + Number(part), 0), 0);
