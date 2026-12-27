# Deploying to Render (free, no card)

One free Render web service runs the API and serves the web app on the same origin, so there is no proxy and no
CORS. A free Render static site, `tenderline-web`, serves the landing page so that it never sleeps. Everything for both is
in this folder: `Dockerfile`, `render.yaml`, `entrypoint.py` and `check_db_privileges.py`.
The Oracle setup (`terraform/`, `docker-compose*.yml`, Caddy) is untouched.

## What changed in the app

All of it is off by default, so the compose stacks and the tests behave as before.

| Variable | Default | Effect |
|:--|:--|:--|
| `SERVE_WEB_DIR` | empty | The API serves the built web app from this folder, with the routing of `frontend/caddy/tenderline.caddy`. `render/Dockerfile` sets it. |
| `DB_POOL_SIZE`, `DB_MAX_OVERFLOW` | 10, 20 | Connection pool of the app database. `render.yaml` uses 3 and 2. |
| `DBOS_SYS_DB_POOL_SIZE` | DBOS default | Pool of DBOS's own connections. `render.yaml` uses 5. |
| `DBOS_USE_LISTEN_NOTIFY` | true | `false` makes DBOS poll instead of using LISTEN/NOTIFY. Only for a pooled database connection. |
| `VITE_APP_URL` | empty | Set when the web app is built, not when it runs. Every page but the landing page then opens at this address. Only the static site uses it. |

## The landing page that never sleeps

The web service sleeps, and Render shows its own loading page while it wakes, so a first visit used to take up to a minute.
Share the static site's address, `https://tenderline-web.onrender.com`, not the server's.

- It is the same web app from the same branch, so there is no second copy of the page to maintain. Tests keep its security
  headers and data credits equal to the server's.
- It passes one public request on to the server: `/v1/metadata`, which every visit makes and which wakes the server. Nothing
  else goes through it, so sign-in, sessions and the API stay on the server's own address.
- **Sign in** waits on Tenderline's own loading screen until that request is answered, then opens the server's address. After
  90 seconds it goes there anyway. It does not ask for `/healthz`, because ad blockers stop requests with that name.
- Static sites use none of the free instance hours. They do share the workspace's 5 GB of bandwidth a month.
- There is no auto-deploy. After a change to the web app, use Manual Deploy on **both** `tenderline` and `tenderline-web`.
- If the server's address changes, change it in both places in `render.yaml`: `VITE_APP_URL` and the rewrite.

## Limits of the free plan

**Render web service** ([docs](https://render.com/docs/free))
- Spins down after 15 minutes without a request and takes about a minute to wake. While it sleeps nothing runs, including the daily ingestion.
- 750 free instance hours per **workspace** per month, shared by every free web service in it. Here that includes the API of the Vintage project (`vintage-api`). One service awake all month uses about 744, and when the hours run out Render suspends all of the workspace's free services until the next month.
- No shell, no persistent disk, 512 MB RAM.

**Render Postgres** (free)
- Expires **30 days** after creation, then 14 days to upgrade before it is deleted. No backups. 1 GB.
- No managed connection pooling, so LISTEN/NOTIFY works.

**Neon** (free, [docs](https://neon.com/docs/introduction/plans))
- 100 compute-unit hours per project per month, about 400 hours at the smallest size, and 1 GB.
- Compute stops after 5 minutes without activity. DBOS polls the database all the time (its scheduler, the approval
  reconciler every 2 minutes), so the compute never sleeps and a month is about 744 hours. Expect the allowance to
  run out around day 16.
- Use the direct host. The `-pooler` host cannot carry LISTEN/NOTIFY (set `DBOS_USE_LISTEN_NOTIFY=false` if you
  must use it, before the first start).
- Render counts traffic to an outside database as service-initiated traffic and may suspend a service that sends a lot of it. This app sends very little.

Neither database lasts a month of continuous use for free. Render's costs you the data after 30 days but is simple to
recreate: notices are public and come back with the next ingestion.

## How it starts

`entrypoint.py` runs first. From `DATABASE_URL` it builds the three URLs Tenderline wants (owner, `tenderline_app`
with `APP_DB_PASSWORD`, and DBOS in the same database, in its own `dbos` schema). It sets `APP_VERSION` from
`RENDER_GIT_COMMIT` so DBOS resumes work after each deploy, and `GITHUB_REDIRECT_URI` from `RENDER_EXTERNAL_URL`.
Anything you set by hand wins. Then `tenderline serve` migrates and starts the API and the DBOS workers in one process.

## Measured

Run locally with the image from `render/Dockerfile`, `ENV=prod`, a 512 MB limit and a non-superuser database owner.

| | |
|:--|:--|
| Image size | 369 MB (the API-only image is 356 MB) |
| Cold start to `/readyz` 200 | 7 s normally, 55 s limited to 0.1 CPU (migrations and 9,454 CPV labels included) |
| Memory after start | 94 MiB of 512 |
| After 120 page and API requests | 105 MiB |
| After `tenderline demo` (392 real TED notices, 245 suggestions, 2 approvals run) | 103 MiB, with `DBOS_USE_LISTEN_NOTIFY=false` |

## Check the database first

Migration 0002 creates the `tenderline_app` role with `CREATE ROLE ... NOBYPASSRLS`. A managed database may not allow
that. With the owner URL (from your computer; the password is never printed):

```bash
uv run python render/check_db_privileges.py "postgresql://user:password@host/dbname"
```

It also logs in as a throwaway role to prove row-level security hides other organisations' rows, and tests LISTEN/NOTIFY.
It removes everything it creates. If it says NOT READY, do not deploy: the app would run without tenant isolation or not at all.

Postgres 16 lets a role with CREATEROLE create `tenderline_app` but not alter it afterwards, and roles belong to the whole
database server. So give each Tenderline database its own server. A second one on the same server fails in migration 0002,
which finds the role and tries to alter it; the checker shows this as the ALTER ROLE warning.

## Keeping the server awake

This is not set up, and the landing page no longer needs it. Render's [acceptable use policy](https://render.com/acceptable-use)
forbids getting around usage restrictions. It does not mention pings, but keeping a free service awake on purpose may count,
and a suspension could affect everything in the workspace. A paid instance is the supported way to stay awake.

If you decide to do it anyway, ping only in working hours. `/healthz` is public and does not touch the database. With
[cron-job.org](https://cron-job.org) (free, no card):

1. Create a job with the URL `https://<your-service>.onrender.com/healthz`, method GET, expected status 200.
2. Schedule: every 10 minutes, Monday to Friday, 08:00 to 18:50, time zone Europe/Dublin.

That is about 250 of the 750 hours in a month. Pinging all month would use about 744 and leave nothing for the other services
in the workspace. Check the total under Billing, Monthly Included Usage.

## Daily collection

It runs at 06:00 UTC. If the service sleeps through it, the missed run starts when the service next wakes; if several were
missed, the first covers the rest. It reads from the last success minus 7 days, so nothing is lost.

To collect at once, without the database password:

1. Render dashboard, `tenderline`, Environment, Edit. Add `INGEST_CRON` with a time about 6 minutes ahead, in UTC: `43 23 * * *`
   means 23:43. Save, rebuild and deploy.
2. Keep the site open so it stays awake. A week of notices takes under a minute to collect.
3. Check Data sources in the app. Then delete `INGEST_CRON` and save again, which puts the time back to 06:00.

`tenderline ingest` does the same from your computer, but needs the database's external URL (see step 5 below).

## Before an interview

1. Five minutes before, open https://tenderline-web.onrender.com and choose **Sign in**. That wakes the server.
2. Sign in and check that To decide and All notices are not empty. If they are, follow "Daily collection" above.
3. Leave the tab open. The server sleeps again after 15 minutes without a request.
4. A day or more ahead, check when the database expires: `tenderline-db`, Info.

## Recreate the database

Every 30 days. The current one expires on **25 January 2027**; the date is on the Info page of `tenderline-db`. This erases
every account, company and decision on the live site, and Render keeps no backup.

1. Render dashboard, `tenderline-db`. Check the name, then Delete Database at the bottom of the page.
2. Blueprints, `tenderline`, Manual sync. It should offer to create `tenderline-db` and update `DATABASE_URL`, and nothing
   else. Approve. The keys already in the service are kept.
3. The sync also deploys the latest commit. Wait until `tenderline` says Live, then open `/readyz`: it should say `ready`.
4. Sign in and set up a company and a watchlist again.
5. Notices come back by themselves at the next daily collection. To have them now, follow "Daily collection" above.
6. Write the new expiry date here.

## Your steps

1. **GitHub OAuth app.** GitHub, Settings, Developer settings, OAuth Apps, New. Homepage URL `https://<service>.onrender.com`,
   callback URL `https://<service>.onrender.com/auth/callback`. Keep the client id and generate a client secret.
   Sign-in is GitHub only because `ENV=prod` turns off the local sign-in.
2. **Render service.** Dashboard, New, Blueprint. Use the public repository URL (no GitHub permission needed, but then
   there is no auto-deploy: use Manual sync to pick up new commits), the `render-deploy` branch, and Blueprint Path
   `render/render.yaml`. Enter `GITHUB_CLIENT_ID`
   and `GITHUB_CLIENT_SECRET` when asked. The first build takes several minutes on the free plan.
3. If the service URL has a suffix (`tenderline-ab12.onrender.com`), use that exact URL in the GitHub OAuth app.
4. **Landing page.** The Blueprint also creates `tenderline-web`. If its name is taken, choose another in `render.yaml`. If the
   service URL has a suffix, change the server's address there too.
5. **First notices.** The ingestion runs at 06:00 UTC. To fill the app now, follow "Daily collection" above, or from your computer, with the database's
   external URL (the one starting `postgresql://`, not the internal one):
   `DBOS_SYSTEM_DATABASE_URL=<external database URL> uv run tenderline ingest`.
   CLI commands need that variable set by hand, because only the server process gets the URLs the entrypoint derives.

To use Groq instead of the fake assistant, set `LLM_PROVIDER_CHAIN=groq,fake` and add `GROQ_API_KEY` in the dashboard.
