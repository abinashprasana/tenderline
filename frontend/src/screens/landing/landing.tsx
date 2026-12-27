import { Link } from "@tanstack/react-router";
import { ArrowRight, Moon, Sun } from "lucide-react";
import { motion, useInView, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef, type ReactNode } from "react";

import { useMetadata } from "@/api/hooks";
import { useSession } from "@/auth/use-session";
import { Logo } from "@/components/logo";
import { Office, Scene } from "@/components/scene";
import { Button } from "@/components/ui/button";
import { setTheme, useTheme } from "@/lib/theme";
import { useTitle } from "@/lib/title";

import DATA_SOURCES from "./data-sources.json";
import { YourDesk } from "./desk";
import { SortThePile } from "./sort";

const EASE = [0.22, 1, 0.36, 1] as const;

export function Landing() {
  const theme = useTheme();
  const session = useSession();
  const metadata = useMetadata();
  useTitle(undefined);
  const start = { signedIn: Boolean(session), devServer: metadata.data?.env === "dev" };

  return (
    <div className="bg-bg text-text">
      <header className="absolute inset-x-0 top-0 z-20">
        <div className="flex h-16 items-center justify-between px-4 sm:px-6 lg:px-10">
          <Logo />
          <nav className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link to={session ? "/app" : "/sign-in"}>{session ? "Open Tenderline" : "Sign in"}</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        <Hero {...start} />
        <SortThePile />
        <YourDesk />
        <AfterYes />
        <Limits />
        <Screenshot theme={theme} />
        <Morning {...start} />
        <Sources data={metadata.data?.data_sources ?? DATA_SOURCES} />
      </main>

      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-xs text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Logo compact />
          <p className="max-w-2xl">{metadata.data?.disclaimer ?? "Tenderline provides information and AI suggestions only. A person decides every action."}</p>
          {metadata.data ? <p className="font-mono">v{metadata.data.version}</p> : null}
        </div>
      </footer>
    </div>
  );
}

function Hero({ signedIn, devServer }: { signedIn: boolean; devServer: boolean }) {
  return (
    <section className="relative isolate flex min-h-[min(100svh,84rem)] flex-col justify-end overflow-hidden lg:justify-start">
      {/* Phones and tablets get the picture on top and the words below it; wider screens put the words on the empty wall. */}
      <div className="absolute inset-x-0 top-14 -z-10 h-[44svh] lg:top-0 lg:h-full">
        <div className="scene-drift absolute inset-0">
          <Office />
        </div>
        <div className="absolute inset-0 hidden bg-gradient-to-r from-bg via-bg/75 via-30% to-transparent to-60% lg:block [[data-theme=light]_&]:via-bg/90 [[data-theme=light]_&]:via-42% [[data-theme=light]_&]:to-64%" />
        <div className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-bg to-transparent lg:h-28 lg:from-bg/80" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-bg to-transparent lg:h-40" />
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 pt-[calc(44svh+3.25rem)] pb-12 sm:px-6 lg:pt-[max(6.5rem,16svh)] lg:pb-20">
        <p className="mb-4 text-sm font-medium text-accent">For Irish companies bidding on public contracts</p>
        <h1 className="text-[clamp(2.2rem,4.3vw,4rem)] leading-[1.02] whitespace-nowrap font-semibold tracking-[-0.035em]">
          {/* Lines are broken by hand, so they do not re-wrap when the font arrives. */}
          The tenders <br />
          worth your time,{" "}
          <span className="block text-accent">
            and nothing done <br />
            without you
          </span>
        </h1>
        <p className="mt-6 max-w-md text-[1.0625rem] leading-relaxed">
          Tenderline reads new public notices from TED and eTenders, keeps the ones that suit your company and tells you why. You say yes or no. Until then, nothing happens.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <StartButton signedIn={signedIn} devServer={devServer} />
          <Button asChild size="lg">
            <a href="#try-a-decision">Try a decision</a>
          </Button>
        </div>
      </div>
    </section>
  );
}

function StartButton({ signedIn, devServer }: { signedIn: boolean; devServer: boolean }) {
  return (
    <Button asChild variant="primary" size="lg">
      <Link to={signedIn ? "/app" : "/sign-in"}>
        {signedIn ? "Open your workspace" : devServer ? "Try it now, no account needed" : "Sign in with GitHub"} <ArrowRight className="size-4" />
      </Link>
    </Button>
  );
}

/* ------------------------------------------------------------------ after a yes */
function AfterYes() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.5 });
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24" aria-labelledby="after-title">
      <h2 id="after-title" className="max-w-xl text-[clamp(1.8rem,3.6vw,2.6rem)] leading-tight font-semibold tracking-[-0.02em]">
        After you say yes
      </h2>
      <div ref={ref} className="mt-12 grid gap-12 md:grid-cols-3 md:gap-10">
        <After title="It goes on the rack" art={<img src="/art/empty-rack.webp" alt="" loading="lazy" className="max-h-28 w-auto" />}>
          The tender joins your pipeline, from first look to won or lost, so nobody has to ask where it stands.
        </After>
        <After
          title="The clock starts"
          art={
            <span className="relative block size-28">
              <img src="/art/clock.webp" alt="" loading="lazy" className="size-full" />
              <span className="clock-hand absolute bottom-1/2 left-[calc(50%-2px)] h-[22%] w-1 origin-bottom rounded-full bg-[oklch(0.25_0.02_60)]" style={{ rotate: seen ? "390deg" : "304deg" }} />
              <span className="clock-hand absolute bottom-1/2 left-[calc(50%-1.5px)] h-[31%] w-[3px] origin-bottom rounded-full bg-[oklch(0.25_0.02_60)]" style={{ rotate: seen ? "1080deg" : "48deg" }} />
            </span>
          }
        >
          Reminders come up in Tenderline before the submission deadline. You choose how many days ahead.
        </After>
        <After title="Changes get flagged" art={<img src="/art/letter-back.webp" alt="" loading="lazy" className="w-36" />}>
          If the buyer corrects the notice or moves the date, you see what changed and decide again.
        </After>
      </div>
    </section>
  );
}

function After({ title, art, children }: { title: string; art: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="flex h-32 items-end" aria-hidden>{art}</div>
      <h3 className="mt-5 text-lg font-semibold">{title}</h3>
      <p className="mt-1.5 max-w-sm leading-relaxed text-muted">{children}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ honest limits */
function Limits() {
  return (
    <section className="border-y border-hairline bg-bg-deep" aria-labelledby="limits-title">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.4fr] lg:py-20">
        <h2 id="limits-title" className="text-[clamp(1.8rem,3.6vw,2.6rem)] leading-tight font-semibold tracking-[-0.02em]">
          What it won't do
        </h2>
        <ul className="flex flex-col divide-y divide-hairline text-[1.0625rem] leading-relaxed">
          <li className="pb-4">It won't bid for you or contact a buyer.</li>
          <li className="py-4">It can misread a notice, so check the source before you commit. The link is always there.</li>
          <li className="pt-4">Reminders show up in Tenderline. It doesn't send email yet.</li>
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ morning */
function Morning({ signedIn, devServer }: { signedIn: boolean; devServer: boolean }) {
  return (
    <section className="night relative isolate mt-12 flex min-h-[30rem] items-end overflow-hidden sm:min-h-[max(34rem,min(42vw,60rem))] sm:items-center" aria-labelledby="morning-title">
      <div className="absolute inset-x-0 top-0 -z-10 h-3/5 sm:h-full">
        <Scene name="office-dawn" widths={[1100, 1800]} ratio={21 / 9} focus={0.72} />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-bg to-transparent sm:hidden" />
      </div>
      <div className="mx-auto w-full max-w-6xl px-4 pt-64 pb-12 sm:px-6 sm:py-20">
        <h2 id="morning-title" className="max-w-md text-[clamp(2rem,4.4vw,3.4rem)] leading-[1.02] font-semibold tracking-[-0.03em]">
          A clear desk by morning
        </h2>
        <p className="mt-4 mb-7 max-w-sm text-[1.0625rem] leading-relaxed">Set up your company and a watchlist. It takes about a minute.</p>
        <StartButton signedIn={signedIn} devServer={devServer} />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ real screenshot */
function Screenshot({ theme }: { theme: "dark" | "light" }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const rotateX = useTransform(scrollYProgress, [0, 0.5, 1], [10, 0, -4]);
  const y = useTransform(scrollYProgress, [0, 1], [40, -40]);
  return (
    <section className="relative overflow-hidden py-12 lg:py-20" aria-labelledby="screen-title">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-10 grid gap-4 lg:grid-cols-[1fr_1fr] lg:items-end">
          <h2 id="screen-title" className="text-[clamp(1.6rem,3.2vw,2.3rem)] leading-tight font-semibold tracking-[-0.02em]">
            Most of the work happens in one inbox
          </h2>
          <p className="text-muted">
            This is the real screen. Best fit comes first, every suggestion says what it will do, and you can get through
            the whole list from the keyboard.
          </p>
        </div>
        <div ref={ref} style={{ perspective: 1600 }}>
          <motion.figure className="glass overflow-hidden rounded-2xl p-1.5" style={reduce ? undefined : { rotateX, y, transformOrigin: "50% 100%" }}>
            <img
              src={`/screens/approvals-${theme}.jpg`}
              alt="The Tenderline approvals screen: a list of notices with fit scores on the left, and on the right one notice's reasons, risks and proposed actions with Approve, Edit and Reject buttons."
              width={1440}
              height={900}
              loading="lazy"
              decoding="async"
              className="block h-auto w-full rounded-xl"
            />
          </motion.figure>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ sources and licences */
interface SourceInfo {
  name?: string;
  publisher?: string;
  source?: string;
  terms?: string;
  licence?: string;
  licence_url?: string;
  attribution?: string;
}

/** The page ships its own copy of the credits (a unit test keeps it equal to the API's), so they never wait for the server. */
function Sources({ data }: { data: Record<string, unknown> }) {
  const entries = Object.entries(data).filter(([, v]) => v && typeof v === "object") as [string, SourceInfo][];
  const policy = data.free_text_policy;
  return (
    <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6" aria-labelledby="sources-title">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
        <div>
          <h2 id="sources-title" className="text-balance text-[clamp(1.5rem,2.8vw,2rem)] leading-tight font-semibold tracking-[-0.02em]">
            Where the notices come from
          </h2>
          {typeof policy === "string" ? <p className="mt-3 text-sm leading-relaxed text-muted">{policy}</p> : null}
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {entries.map(([key, source], index) => (
            <motion.li
              key={key}
              className="panel flex flex-col gap-3 p-5"
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.56, delay: index * 0.08, ease: EASE }}
            >
              <h3 className="font-medium">{source.name ?? key}</h3>
              {source.publisher ? <p className="text-sm text-muted">{source.publisher}</p> : null}
              {source.attribution ? <p className="text-xs leading-relaxed text-faint">{source.attribution}</p> : null}
              <p className="mt-auto flex flex-wrap gap-3 text-sm">
                {source.source ? <ExternalLink href={source.source}>Source</ExternalLink> : null}
                {source.licence_url ? <ExternalLink href={source.licence_url}>{source.licence ?? "Licence"}</ExternalLink> : null}
                {source.terms ? <ExternalLink href={source.terms}>Terms of reuse</ExternalLink> : null}
              </p>
            </motion.li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="text-accent underline decoration-accent/30 underline-offset-4 hover:decoration-accent">
      {children}
    </a>
  );
}
