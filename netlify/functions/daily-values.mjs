// Netlify scheduled function: once a day, after the US market closes, it asks the site to save each active
// wallet's value. Does nothing until CRON_SECRET is set (Functions scope).
export default async () => {
  const secret = process.env.CRON_SECRET, site = process.env.URL;
  if (!secret || !site) { console.log("daily-values: CRON_SECRET or URL is not set; skipped"); return; }
  const r = await fetch(`${site}/api/cron/values`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
  console.log("daily-values", r.status, await r.text());
};
export const config = { schedule: "30 23 * * *" };
