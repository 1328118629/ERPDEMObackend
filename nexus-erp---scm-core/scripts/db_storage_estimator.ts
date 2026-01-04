type Options = {
  name: string;
  tps?: number;
  eventsPerRequest?: number;
  rowsPerDay?: number;
  rowBytes: number;
  retentionDays: number;
  indexMultiplier: number;
};

const DEFAULTS: Options = {
  name: "state_logs",
  rowBytes: 800,
  retentionDays: 90,
  indexMultiplier: 2.5,
};

function parseNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === "--name") {
      opts.name = next || opts.name;
      i += 1;
    } else if (key === "--tps") {
      opts.tps = parseNumber(next);
      i += 1;
    } else if (key === "--events-per-request") {
      opts.eventsPerRequest = parseNumber(next);
      i += 1;
    } else if (key === "--rows-per-day") {
      opts.rowsPerDay = parseNumber(next);
      i += 1;
    } else if (key === "--row-bytes") {
      const v = parseNumber(next);
      if (v !== undefined) opts.rowBytes = v;
      i += 1;
    } else if (key === "--retention-days") {
      const v = parseNumber(next);
      if (v !== undefined) opts.retentionDays = v;
      i += 1;
    } else if (key === "--index-multiplier") {
      const v = parseNumber(next);
      if (v !== undefined) opts.indexMultiplier = v;
      i += 1;
    } else if (key === "--help" || key === "-h") {
      printHelp();
      process.exit(0);
    }
  }
  return opts;
}

function printHelp(): void {
  const msg = [
    "Usage:",
    "  npx tsx scripts/db_storage_estimator.ts --tps 50 --events-per-request 4",
    "  npx tsx scripts/db_storage_estimator.ts --rows-per-day 3000000",
    "",
    "Options:",
    "  --name <table>               Table name label (default: state_logs)",
    "  --tps <num>                  Requests per second",
    "  --events-per-request <num>   Events per request",
    "  --rows-per-day <num>         Direct daily rows (skip tps calc)",
    "  --row-bytes <num>            Avg row size in bytes (default: 800)",
    "  --retention-days <num>       Hot retention days (default: 90)",
    "  --index-multiplier <num>     Data + index multiplier (default: 2.5)",
  ].join("\n");
  console.log(msg);
}

function bytesToGiB(bytes: number): number {
  return bytes / (1024 * 1024 * 1024);
}

function formatGiB(value: number): string {
  return `${value.toFixed(2)} GiB`;
}

function main(): void {
  const opts = parseArgs(process.argv.slice(2));
  const rowsPerDay =
    opts.rowsPerDay ??
    (opts.tps !== undefined && opts.eventsPerRequest !== undefined
      ? opts.tps * opts.eventsPerRequest * 86400
      : undefined);

  if (!rowsPerDay || rowsPerDay <= 0) {
    printHelp();
    console.error("\nMissing rows-per-day or tps + events-per-request.");
    process.exit(1);
  }

  const rawBytesPerDay = rowsPerDay * opts.rowBytes;
  const effectiveBytesPerDay = rawBytesPerDay * opts.indexMultiplier;
  const rawGiBPerDay = bytesToGiB(rawBytesPerDay);
  const effectiveGiBPerDay = bytesToGiB(effectiveBytesPerDay);
  const hotGiB = effectiveGiBPerDay * opts.retentionDays;
  const rowsPerMonth = rowsPerDay * 30;

  console.log(`Table: ${opts.name}`);
  console.log(`Rows/day: ${Math.round(rowsPerDay).toLocaleString()}`);
  console.log(`Rows/month (30d): ${Math.round(rowsPerMonth).toLocaleString()}`);
  console.log(`Row size (bytes): ${opts.rowBytes}`);
  console.log(`Index multiplier: ${opts.indexMultiplier}`);
  console.log(`Raw/day: ${formatGiB(rawGiBPerDay)} | With index: ${formatGiB(effectiveGiBPerDay)}`);
  console.log(`Hot retention (${opts.retentionDays}d): ${formatGiB(hotGiB)}`);
}

main();
