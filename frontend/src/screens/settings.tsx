import { Check, Trash2, UserPlus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { ApiError, describeError } from "@/api/errors";
import {
  useAddMember,
  useChangeRole,
  useMembers,
  useOrgDetails,
  usePatchOrg,
  useRemoveMember,
  type Member,
  type OrgProfile,
} from "@/api/hooks";
import { useCan, useOrg } from "@/app/org";
import { useSession } from "@/auth/use-session";
import { TagInput } from "@/components/tag-input";
import { GuidePreferences } from "@/components/tenderline-guide";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ErrorState, PageHeader, SkeletonRows } from "@/components/ui/states";
import { SwitchRow } from "@/components/ui/switch";
import { resetTips } from "@/lib/first-run";
import { NEED, ROLE_LABEL, ROLES, type Role } from "@/lib/permissions";
import { setReducedTransparency, setShortcutsOn, setTheme, useReducedTransparency, useShortcutsOn, useTheme } from "@/lib/theme";

const TIMEZONES = ["Europe/Dublin", "Europe/London", "Europe/Brussels", "Europe/Paris", "Europe/Berlin", "UTC"];

export function Settings() {
  const org = useOrg();
  const isAdmin = useCan("admin");
  const details = useOrgDetails(org.id);
  return (
    <div className="max-w-5xl">
      <PageHeader title="Settings" art="tray" description={isAdmin ? "Your company, your team, and how Tenderline looks and behaves for you." : `${NEED.admin} You can see the current values.`} />
      <div className="flex flex-col gap-12">
        {details.isPending ? (
          <SkeletonRows rows={4} />
        ) : details.isLoadingError ? (
          <ErrorState error={details.error} onRetry={() => void details.refetch()} />
        ) : (
          <ProfileForm key={details.data.id} initialName={details.data.name} initialTimezone={details.data.timezone} profile={details.data.profile as OrgProfile} readOnly={!isAdmin} />
        )}
        <Members readOnly={!isAdmin} />
        <Appearance />
        <WrenAndHelp />
      </div>
    </div>
  );
}

/** One topic: what it is about on the left, its controls on the right. On narrow screens they stack. */
function Section({ id, title, about, target, children }: { id: string; title: string; about: ReactNode; target?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-x-10 gap-y-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div>
        <h2 id={id} data-wren-target={target} className="text-lg font-semibold tracking-[-0.01em]">
          {title}
        </h2>
        <div className="mt-1 text-sm leading-relaxed text-muted">{about}</div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** What the assistant gets from each part of the profile, and how much of it is filled in. */
const PROFILE_PARTS: { key: keyof OrgProfile; label: string; why: string }[] = [
  { key: "description", label: "What you do", why: "the main thing it compares each notice against" },
  { key: "capabilities", label: "Capabilities", why: "named skills it looks for in the notice" },
  { key: "certifications", label: "Certifications", why: "so it can flag tenders that require one you lack" },
  { key: "regions", label: "Regions", why: "to spot work outside where you deliver" },
  { key: "min_contract_value", label: "Contract size", why: "to flag tenders too small or too large for you" },
];

function filled(form: OrgProfile, key: keyof OrgProfile): boolean {
  if (key === "min_contract_value") return form.min_contract_value != null || form.max_contract_value != null;
  const value = form[key];
  return Array.isArray(value) ? value.length > 0 : typeof value === "string" ? value.trim().length >= 20 : value != null;
}

function ProfileMeter({ form }: { form: OrgProfile }) {
  const done = PROFILE_PARTS.filter((part) => filled(form, part.key));
  const missing = PROFILE_PARTS.filter((part) => !filled(form, part.key));
  const pct = Math.round((done.length / PROFILE_PARTS.length) * 100);
  return (
    <div className="note rounded-xl p-5">
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-semibold">{missing.length ? "What the assistant is missing" : "The assistant has everything it uses"}</p>
        <p className="shrink-0 text-sm text-muted">
          {done.length} of {PROFILE_PARTS.length}
        </p>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completeness">
        <motion.div className="h-full w-full origin-left rounded-full bg-accent" initial={false} animate={{ scaleX: pct / 100 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }} />
      </div>
      {missing.length ? (
        <ul className="mt-3 flex flex-col gap-1 text-sm">
          {missing.slice(0, 3).map((part) => (
            <li key={part.key}>
              {part.label}: <span className="text-muted">{part.why}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ProfileForm({ initialName, initialTimezone, profile, readOnly }: { initialName: string; initialTimezone: string | null; profile: OrgProfile; readOnly: boolean }) {
  const org = useOrg();
  const patch = usePatchOrg(org.id);
  const [name, setName] = useState(initialName);
  const [timezone, setTimezone] = useState(initialTimezone ?? "Europe/Dublin");
  const [form, setForm] = useState<OrgProfile>({
    description: profile.description ?? "",
    capabilities: profile.capabilities ?? [],
    regions: profile.regions ?? [],
    certifications: profile.certifications ?? [],
    min_contract_value: profile.min_contract_value ?? null,
    max_contract_value: profile.max_contract_value ?? null,
  });
  const set = <K extends keyof OrgProfile>(key: K, value: OrgProfile[K]) => setForm((f) => ({ ...f, [key]: value }));
  // What the server has, to know whether there is anything to save.
  const [saved, setSaved] = useState({ name, timezone, form });
  const changed = JSON.stringify({ name, timezone, form }) !== JSON.stringify(saved);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await patch.mutateAsync({ name: name.trim(), timezone, profile: form });
    setSaved({ name, timezone, form });
    toast.success("Saved. The assistant uses it from its next assessment.");
  };
  const discard = () => {
    setName(saved.name);
    setTimezone(saved.timezone);
    setForm(saved.form);
  };

  return (
    <form onSubmit={(e) => void submit(e).catch(() => {})} className="flex flex-col gap-12">
      <Section id="company" title="Your company" about="The name on your workspace, and where you work from.">
        <fieldset disabled={readOnly} className="panel grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Company name">{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={200} required />}</Field>
          <Field label="Timezone" hint="Dates and reminders follow the clock on each person's own device.">
            {(p) => (
              <Select {...p} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                {TIMEZONES.map((tz) => (
                  <option key={tz}>{tz}</option>
                ))}
              </Select>
            )}
          </Field>
        </fieldset>
      </Section>

      <Section id="profile" title="Company profile" target="company-profile" about="The assistant reads this to judge whether a tender fits. Plain, specific words work best.">
        <div className="flex flex-col gap-3">
          <ProfileMeter form={form} />
          <fieldset disabled={readOnly} className="panel flex flex-col gap-4 p-5">
            <Field label="What you do">{(p) => <Textarea {...p} value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={2000} />}</Field>
            <Field label="Capabilities" hint="Skills the assistant looks for in a notice.">
              {(p) => <TagInput {...p} value={form.capabilities ?? []} onChange={(v) => set("capabilities", v)} placeholder="managed IT, cloud…" />}
            </Field>
            <Field label="Certifications" hint="So it can warn you when a tender asks for one you don't have.">
              {(p) => <TagInput {...p} value={form.certifications ?? []} onChange={(v) => set("certifications", v)} placeholder="ISO 27001…" />}
            </Field>
            <Field label="Regions you deliver in" hint="Country codes (IRL) or regions, as you would describe them.">
              {(p) => <TagInput {...p} value={form.regions ?? []} onChange={(v) => set("regions", v)} />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Smallest contract (€)">
                {(p) => <Input {...p} type="number" min={0} value={form.min_contract_value ?? ""} onChange={(e) => set("min_contract_value", e.target.value === "" ? null : Number(e.target.value))} />}
              </Field>
              <Field label="Largest contract (€)">
                {(p) => <Input {...p} type="number" min={0} value={form.max_contract_value ?? ""} onChange={(e) => set("max_contract_value", e.target.value === "" ? null : Number(e.target.value))} />}
              </Field>
            </div>
          </fieldset>
        </div>
      </Section>

      {/* Appears only when there is something to save, and stays in reach however far down the form you are. */}
      <AnimatePresence>
        {changed && !readOnly ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="glass glass-strong sticky bottom-20 z-20 -mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3 lg:bottom-5 lg:ml-[17.5rem]"
          >
            <p className="text-sm font-medium" role="status">
              You have unsaved changes
            </p>
            <div className="flex gap-2">
              <Button onClick={discard} type="button" variant="ghost">
                Discard
              </Button>
              <Button type="submit" variant="primary" pending={patch.isPending}>
                Save
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </form>
  );
}

/** Per-browser preferences. Nothing here is stored on the server. */
function Appearance() {
  const theme = useTheme();
  const reduced = useReducedTransparency();
  return (
    <Section id="appearance" title="Appearance" about="Saved in this browser only.">
      <div className="panel divide-y divide-hairline">
        <div className="p-5" role="group" aria-label="Theme">
          <p className="font-medium">Theme</p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
            {(["dark", "light"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={theme === t}
                onClick={() => setTheme(t)}
                className="group overflow-hidden rounded-xl border border-hairline-strong text-left transition-[border-color,box-shadow] hover:border-accent aria-pressed:border-accent aria-pressed:shadow-[0_0_0_1px_var(--accent)]"
              >
                <img src={`/art/office-${t === "dark" ? "night" : "day"}-960.webp`} alt="" loading="lazy" className="aspect-video w-full object-cover object-right" />
                <span className="flex items-center justify-between px-3 py-2 text-sm font-medium">
                  {t === "dark" ? "Dark, the night shift" : "Light, the morning"}
                  <Check className="size-4 text-accent opacity-0 group-aria-pressed:opacity-100" aria-hidden />
                </span>
              </button>
            ))}
          </div>
        </div>
        <SwitchRow label="Reduce transparency" hint="Solid panels instead of frosted glass." checked={reduced} onChange={setReducedTransparency} />
      </div>
    </Section>
  );
}

function WrenAndHelp() {
  const shortcuts = useShortcutsOn();
  return (
    <Section
      id="help"
      title="Wren and help"
      about={
        <>
          The guide, tips and keyboard. Saved in this browser only.
          <img src="/art/wren-up.webp" alt="" loading="lazy" className="mt-2 -ml-5 size-32 max-lg:hidden" />
        </>
      }
    >
      <div className="panel divide-y divide-hairline">
        <GuidePreferences />
        <SwitchRow
          label="Single-key shortcuts"
          hint="Keys such as j, k and a. Turn them off if you use speech input or press them by accident."
          checked={shortcuts}
          onChange={setShortcutsOn}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3.5">
          <span>
            <span className="block font-medium">Tips and introductions</span>
            <span className="mt-0.5 block text-[0.8125rem] text-muted">Show the getting-started list and every page introduction again.</span>
          </span>
          <Button
            size="sm"
            onClick={() => {
              resetTips();
              toast.success("Tips are back. You will see them as you move around.");
            }}
          >
            Show tips again
          </Button>
        </div>
      </div>
    </Section>
  );
}

/** What each role adds, from least to most. */
const ROLE_NOTES = [
  ["Viewers", "can look."],
  ["Reviewers", "also decide suggestions."],
  ["Bid managers", "also change watchlists and the pipeline."],
  ["Owners", "do everything, including this page."],
] as const;

function Members({ readOnly }: { readOnly: boolean }) {
  const org = useOrg();
  const members = useMembers(org.id);
  const add = useAddMember(org.id);
  const [login, setLogin] = useState("");
  const [role, setRole] = useState<Role>("reviewer");
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await add.mutateAsync({ login: login.trim(), role });
      toast.success(`${login.trim()} added`);
      setLogin("");
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === "not_found" ? "No one with that GitHub login has signed in to Tenderline yet. Ask them to sign in once, then add them." : describeError(caught));
    }
  };

  return (
    <Section
      id="members"
      title="Members"
      target="team"
      about={
        <dl className="flex flex-col gap-1">
          {ROLE_NOTES.map(([name, note]) => (
            <div key={name}>
              <dt className="inline font-medium text-text">{name}</dt> <dd className="inline">{note}</dd>
            </div>
          ))}
        </dl>
      }
    >
      <div className="panel flex flex-col gap-4 p-5">
      {members.isPending ? (
        <SkeletonRows rows={3} />
      ) : members.isLoadingError ? (
        <ErrorState error={members.error} onRetry={() => void members.refetch()} />
      ) : (
        <ul className="divide-y divide-hairline">
          {(members.data ?? []).map((member) => (
            <MemberRow key={member.user_id} member={member} readOnly={readOnly} />
          ))}
        </ul>
      )}
      {readOnly ? null : (
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-2 border-t border-hairline pt-4">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="GitHub login" className="min-w-40 flex-1" error={error ?? undefined}>
              {(p) => <Input {...p} value={login} onChange={(e) => setLogin(e.target.value)} required maxLength={100} />}
            </Field>
            <Select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as Role)} className="w-36">
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
            <Button type="submit" pending={add.isPending}>
              <UserPlus className="size-4" /> Add
            </Button>
          </div>
        </form>
      )}
      </div>
    </Section>
  );
}

function MemberRow({ member, readOnly }: { member: Member; readOnly: boolean }) {
  const org = useOrg();
  const session = useSession();
  const change = useChangeRole(org.id);
  const remove = useRemoveMember(org.id);
  const [confirming, setConfirming] = useState(false);
  const role = change.isPending && change.variables ? change.variables.role : member.role;
  const isMe = session?.userId === member.user_id;
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5">
      <span className="grid size-8 place-items-center rounded-full bg-surface-3 text-sm font-semibold">{member.login.slice(0, 1).toUpperCase()}</span>
      <span className="min-w-[9rem] flex-1">
        <span className="block truncate text-sm font-medium">
          {member.name ?? member.login} {isMe ? <span className="text-faint">(you)</span> : null}
        </span>
        <span className="block text-xs text-faint">{member.login}</span>
      </span>
      {readOnly ? (
        <span className="text-sm text-muted">{ROLE_LABEL[member.role as Role] ?? member.role}</span>
      ) : (
        <>
          <Select
            aria-label={`Role for ${member.login}`}
            value={role}
            className="w-36"
            disabled={change.isPending}
            onChange={(e) => change.mutate({ userId: member.user_id, role: e.target.value }, { onSuccess: () => toast.success("Role changed") })}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Remove ${member.login}`}
            disabled={remove.isPending}
            onClick={() => setConfirming(true)}
          >
            <Trash2 className="size-4" />
          </Button>
          <Dialog
            open={confirming}
            onOpenChange={setConfirming}
            title={isMe ? "Leave this organisation?" : `Remove ${member.login}?`}
            description={isMe ? `You will lose access to ${org.name} straight away. Another owner would have to add you back.` : `They will lose access to ${org.name} straight away. Their past decisions stay in the audit log, and you can add them again later.`}
            footer={
              <>
                <Button onClick={() => setConfirming(false)}>Cancel</Button>
                <Button
                  variant="danger"
                  pending={remove.isPending}
                  onClick={() =>
                    remove.mutate(member.user_id, {
                      onSuccess: () => toast(`${member.login} removed`),
                      onSettled: () => setConfirming(false),
                    })
                  }
                >
                  {isMe ? "Leave" : "Remove"}
                </Button>
              </>
            }
          />
        </>
      )}
    </li>
  );
}
