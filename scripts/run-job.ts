// Calls a scheduled job of the running app, the way the platform does it: an
// HTTP request that carries the shared secret.
async function main(): Promise<void> {
  const job = process.argv[2];
  const response = await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/crons/${job}`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  console.log(response.status, await response.text());
  process.exitCode = response.ok ? 0 : 1;
}

main().catch((error) => {
  console.error('The app does not answer. Is `yarn dev` running?', error);
  process.exitCode = 1;
});

export {};
