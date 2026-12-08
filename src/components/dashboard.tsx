"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState,useEffect } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bot,
  Check,
  ChevronRight,
  CircleHelp,
  Command,
  FileText,
  LayoutDashboard,
  LogOut,
  Mail,
  Package,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Row } from "@/lib/model";
import Modal from "./modal";
type Props = {
  section: string;
  data: Record<string, Row[]>;
  mockMode: boolean;
  gmailEmail: string | null;
  baseUrl: string;
};
const navigation = [
  ["overview", "Overview", LayoutDashboard],
  ["prospects", "Prospects", Users],
  ["campaigns", "Campaigns", Mail],
  ["drafts", "Email drafts", FileText],
  ["customers", "Customers", Users],
  ["payments", "Payments", Wallet],
  ["chatbots", "Chatbot configuration", Bot],
  ["deliveries", "Deliveries", Package],
  ["settings", "Settings", Settings],
] as const;
const text = (v: unknown) => String(v ?? "");
function Status({ value }: { value: unknown }) {
  const s = text(value);
  return (
    <span
      className={`status ${["paid", "sent", "approved", "ready", "confirmed", "active", "researched"].includes(s) ? "green" : ["failed", "uncertain"].includes(s) ? "red" : ""}`}
    >
      <i />
      {s.replaceAll("_", " ") || "new"}
    </span>
  );
}
export default function Dashboard({
  section,
  data,
  mockMode,
  gmailEmail,
  baseUrl,
}: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<{ kind: string; row?: Row } | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = (table: string) => data[table] || [];
  const prospects = rows("prospects"),
    campaigns = rows("campaigns"),
    drafts = rows("email_drafts"),
    payments = rows("payments"),
    deliveries = rows("deliveries");
  const paid = payments.filter((p) => p.status === "paid");
  const queued=section==='campaigns'&&campaigns.some(c=>c.dispatch_state==='queued');
  useEffect(()=>{if(!queued)return;const timer=setInterval(()=>router.refresh(),5000);return ()=>clearInterval(timer);},[queued,router]);
  const revenue = paid.reduce((n, p) => n + Number(p.amount), 0) / 100;
  const title = navigation.find((n) => n[0] === section)?.[1] || "Overview";
  async function action(input: Record<string, unknown>, close = true) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const perform=async()=>{const r = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.error);
      return result;};
      let result=await perform();
      while(input.action==='draft.generate'&&result.remaining>0){
        setNotice(`Generated ${result.total-result.remaining} of ${result.total} drafts…`);
        result=await perform();
      }
      if(result.queued)setNotice(mockMode?'Demo campaign queued for simulated delivery.':'Campaign queued for automatic Gmail delivery.');
      else if (result.url) {
        if (input.action === "checkout")
          setNotice(
            `Checkout created. ${mockMode ? "Open Payments to simulate a verified payment." : "Copy and share the Checkout URL with the customer: " + result.url}`,
          );
        else window.open(result.url, "_blank", "noopener,noreferrer");
      } else
        setNotice(
          mockMode
            ? "Demo updated. No external service was contacted."
            : "Changes saved.",
        );
      if (close) setModal(null);
      router.refresh();
      return result;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function formSubmit(actionName: string, extra: Record<string, unknown> = {}) {
    return (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      action({ action: actionName, ...Object.fromEntries(f), ...extra });
    };
  }
  const filtered = (r: Row[]) =>
    r.filter((p) =>
      JSON.stringify(p).toLowerCase().includes(query.toLowerCase()),
    );
  const button = (label: string, onClick: () => void, secondary = true) => (
    <button
      className={secondary ? "secondary small" : "small"}
      disabled={busy}
      onClick={onClick}
    >
      {label}
    </button>
  );
  const prospectName = (id: unknown) =>
    text(prospects.find((p) => p.id === id)?.name || "Business");
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/overview">
          <div className="brand-icon">
            <Command size={22} />
          </div>
          <span>
            Chatbot<span>Sales Engine</span>
          </span>
        </Link>
        <div className="workspace">
          <div className="avatar">S</div>
          <div>
            Sales workspace<small>Personal workspace</small>
          </div>
          <ChevronRight size={15} />
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {navigation.map(([path, label, Icon]) => (
            <Link
              className={section === path ? "active" : ""}
              href={`/${path}`}
              key={path}
            >
              <Icon size={18} />
              <span>{label}</span>
              {path === "drafts" &&
                drafts.filter((d) => d.status === "draft").length > 0 && (
                  <b>{drafts.filter((d) => d.status === "draft").length}</b>
                )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="trust-card">
            <ShieldCheck size={19} />
            <strong>People stay in control.</strong>
            <p>Every campaign starts with your approval.</p>
          </div>
          <a
            href="https://developers.google.com/gmail/api/guides"
            target="_blank"
            rel="noreferrer"
          >
            <CircleHelp size={17} /> Help & resources <ArrowUpRight size={14} />
          </a>
          <button
            className="profile-button"
            onClick={async () => {
              await fetch("/api/auth", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "logout" }),
              });
              router.push("/login");
              router.refresh();
            }}
          >
            <div className="avatar pale">SW</div>
            <span>
              Sales workspace
              <small>
                {mockMode ? "Local demo account" : "Connected account"}
              </small>
            </span>
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <div className="main-wrap">
        <header className="topbar">
          <span>
            Workspace <ChevronRight size={14} /> <strong>{title}</strong>
          </span>
          <div>
            <span className="environment">
              <i />
              {mockMode ? "Mock mode · no live activity" : "Connected mode"}
            </span>
            <span className="top-avatar">SW</span>
          </div>
        </header>
        <main className="dashboard">
          <div className="page-heading">
            <div>
              <span className="eyebrow">YOUR SALES WORKSPACE</span>
              <h1>
                {section === "overview"
                  ? "A little outreach. A lot of possibility."
                  : title}
              </h1>
              <p>
                {section === "overview"
                  ? "Turn the right conversations into your next chatbot customers."
                  : (
                      {
                        prospects:
                          "Thoughtful outreach starts with verified, user-provided contacts.",
                        campaigns:
                          "Small, focused campaigns. A maximum of 50 prospects each.",
                        drafts:
                          "Review every word. Edit, approve, and send with intention.",
                        customers:
                          "Every business you’ve helped get a little more conversational.",
                        payments: "One product. One payment. Exactly $200 USD.",
                        chatbots:
                          "Give each business an assistant grounded in approved knowledge.",
                        deliveries:
                          "From a verified payment to a ready-to-install chatbot.",
                        settings:
                          "Your integrations, sender identity and workspace preferences.",
                      } as Record<string, string>
                    )[section]}
              </p>
            </div>
            <button
              onClick={() =>
                setModal({
                  kind: section === "prospects" ? "import" : "campaign",
                })
              }
            >
              <Plus size={16} />
              {section === "prospects" ? "Import prospects" : "New campaign"}
            </button>
          </div>
          {(notice || error) && (
            <div
              role={error ? "alert" : "status"}
              className={`notice ${error ? "error" : ""}`}
            >
              {error || notice}
              <button
                aria-label="Dismiss notification"
                onClick={() => {
                  setError("");
                  setNotice("");
                }}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {section === "overview" && (
            <>
              <div className="metrics">
                <Metric
                  title="Total prospects"
                  value={prospects.length}
                  note="Your next conversations"
                  icon={<Users size={19} />}
                />
                <Metric
                  title="Active campaigns"
                  value={campaigns.filter((c) => c.status !== "sent").length}
                  note="Up to 50 prospects per campaign"
                  icon={<Mail size={19} />}
                />
                <Metric
                  title="Chatbots sold"
                  value={paid.length}
                  note="$200 one-time per chatbot"
                  icon={<Bot size={19} />}
                />
                <Metric
                  title="Total revenue"
                  value={`$${revenue.toLocaleString()}`}
                  note="USD · verified payments only"
                  icon={<Wallet size={19} />}
                  accent
                />
              </div>
              <div className="overview-grid">
                <section className="card campaigns-card">
                  <div className="card-heading">
                    <div>
                      <h2>Your campaigns</h2>
                      <p>A clear view of what’s moving forward.</p>
                    </div>
                    <Link href="/campaigns">
                      View all <ArrowRight size={14} />
                    </Link>
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th>CAMPAIGN</th>
                        <th>PROSPECTS</th>
                        <th>STATUS</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {campaigns.slice(0, 5).map((c, i) => (
                        <tr key={c.id}>
                          <td>
                            <div className="campaign-cell">
                              <span className={`campaign-icon tone-${i % 3}`}>
                                <Mail size={17} />
                              </span>
                              <div>
                                <strong>{text(c.name)}</strong>
                                <small>
                                  Created{" "}
                                  {new Date(c.created_at).toLocaleDateString(
                                    "en-US",
                                    {
                                      month: "short",
                                      day: "numeric",
                                      timeZone: "UTC",
                                    },
                                  )}
                                </small>
                              </div>
                            </div>
                          </td>
                          <td>
                            {
                              prospects.filter((p) => p.campaign_id === c.id)
                                .length
                            }
                            <span className="muted"> / 50</span>
                          </td>
                          <td>
                            <Status value={c.status} />
                          </td>
                          <td>
                            <Link
                              className="icon-link"
                              aria-label={`Open ${c.name}`}
                              href="/campaigns"
                            >
                              <ArrowUpRight size={17} />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!campaigns.length && (
                    <Empty label="Create your first campaign to get started." />
                  )}
                  <div className="card-footer">
                    <ShieldCheck size={15} /> Nothing sends until you review and
                    confirm.
                  </div>
                </section>
                <section className="offer-card">
                  <span className="offer-icon">
                    <Bot size={26} />
                    <Sparkles size={14} />
                  </span>
                  <span className="eyebrow">YOUR PRODUCT, SIMPLIFIED</span>
                  <h2>
                    A smarter website.
                    <br />A single price.
                  </h2>
                  <div className="price">
                    $200<span>USD / one time</span>
                  </div>
                  <p>
                    Custom AI chatbots that help businesses answer questions and
                    connect with visitors.
                  </p>
                  <ul>
                    <li>
                      <Check /> Business-specific knowledge
                    </li>
                    <li>
                      <Check /> An easy-to-install website widget
                    </li>
                    <li>
                      <Check /> Secure, private delivery
                    </li>
                  </ul>
                  <Link href="/chatbots">
                    Manage your chatbots <ArrowUpRight size={17} />
                  </Link>
                </section>
              </div>
              <div className="overview-grid lower-grid">
                <section className="card">
                  <div className="card-heading">
                    <div>
                      <h2>From prospect to possibility</h2>
                      <p>
                        Your workflow, with a human at every important step.
                      </p>
                    </div>
                    <BarChart3 size={19} className="muted" />
                  </div>
                  <div className="workflow">
                    {[
                      [
                        "01",
                        "Find your people",
                        "Import verified contacts",
                        Users,
                      ],
                      [
                        "02",
                        "Make it personal",
                        "Generate & review drafts",
                        FileText,
                      ],
                      [
                        "03",
                        "Start a conversation",
                        "Approve, confirm & send",
                        Mail,
                      ],
                      [
                        "04",
                        "Deliver the value",
                        "Verified payment → chatbot",
                        Package,
                      ],
                    ].map(([num, name, desc, Icon]) => {
                      const I = Icon as typeof Users;
                      return (
                        <div key={text(num)}>
                          <span className="workflow-number">{text(num)}</span>
                          <I size={20} />
                          <strong>{text(name)}</strong>
                          <small>{text(desc)}</small>
                        </div>
                      );
                    })}
                  </div>
                </section>
                <section className="card activity-card">
                  <div className="card-heading">
                    <div>
                      <h2>Ready for your attention</h2>
                      <p>The next steps that matter.</p>
                    </div>
                    <span className="subtle-dot" />
                  </div>
                  <Link href="/drafts">
                    <span className="attention-icon">
                      <FileText size={19} />
                    </span>
                    <span>
                      <strong>
                        {drafts.filter((d) => d.status === "draft").length}{" "}
                        drafts to review
                      </strong>
                      <small>Good conversations deserve a second look.</small>
                    </span>
                    <ChevronRight size={16} />
                  </Link>
                  <Link href="/deliveries">
                    <span className="attention-icon lilac">
                      <Package size={19} />
                    </span>
                    <span>
                      <strong>
                        {
                          deliveries.filter((d) => d.status === "pending")
                            .length
                        }{" "}
                        deliveries in progress
                      </strong>
                      <small>Keep your customers moving forward.</small>
                    </span>
                    <ChevronRight size={16} />
                  </Link>
                </section>
              </div>
              <div className="bottom-note">
                <ShieldCheck size={15} /> Built for careful outreach. Private by
                default. Approved by you.
              </div>
            </>
          )}
          {section !== "overview" && (
            <>
              <div className="section-toolbar">
                <div className="search">
                  <Search size={16} />
                  <input
                    aria-label="Search records"
                    placeholder={`Search ${title.toLowerCase()}…`}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <span>
                  {section === "campaigns"
                    ? campaigns.length
                    : section === "prospects"
                      ? prospects.length
                      : section === "drafts"
                        ? drafts.length
                        : ""}{" "}
                  {["campaigns", "prospects", "drafts"].includes(section)
                    ? "records"
                    : ""}
                </span>
              </div>
              {section === "prospects" && (
                <section className="card">
                  <Table
                    headings={[
                      "Business / contact",
                      "Campaign",
                      "Research",
                      "Actions",
                    ]}
                    empty="Import a CSV to add your first prospects."
                  >
                    {filtered(prospects).map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{text(p.name)}</strong>
                          <small>{text(p.email)}</small>
                          <a
                            href={text(p.website)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Website ↗
                          </a>
                        </td>
                        <td>
                          {text(
                            campaigns.find((c) => c.id === p.campaign_id)?.name,
                          )}
                        </td>
                        <td>
                          <Status value={p.status} />
                        </td>
                        <td>
                          <div className="actions">
                            {button("Edit", () =>
                              setModal({ kind: "prospect", row: p }),
                            )}
                            {button("Research", () =>
                              action({ action: "prospect.research", id: p.id }),
                            )}
                            {button("$200 checkout", () =>
                              action({ action: "checkout", id: p.id }),
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Table>
                  <div className="card-footer">
                    Use only user-provided contacts. Research reads the supplied
                    public website; it never searches for email addresses.
                  </div>
                </section>
              )}
              {section === "campaigns" && (
                <div className="campaign-list">
                  {filtered(campaigns).map((c) => (
                    <section className="card campaign-detail" key={c.id}>
                      <div className="card-heading">
                        <div className="campaign-cell">
                          <span className="campaign-icon">
                            <Mail size={19} />
                          </span>
                          <div>
                            <h2>{text(c.name)}</h2>
                            <p>
                              {
                                prospects.filter((p) => p.campaign_id === c.id)
                                  .length
                              }{" "}
                              / 50 prospects ·{" "}
                              {
                                drafts.filter(
                                  (d) =>
                                    d.campaign_id === c.id &&
                                    d.status === "approved",
                                ).length
                              }{" "}
                              approved drafts
                            </p>
                          </div>
                        </div>
                        <Status value={c.status} />
                      </div>
                      <div className="campaign-actions">
                        {button("1. Import contacts", () =>
                          setModal({ kind: "import", row: c }),
                        )}
                        {button("2. Generate drafts", () =>
                          action({ action: "draft.generate", id: c.id, batchSize:3 }),
                        )}
                        <Link className="button secondary small" href="/drafts">
                          3. Review drafts
                        </Link>
                        {button("4. Approve campaign", () =>
                          action({ action: "campaign.approve", id: c.id }),
                        )}
                        {['approved','confirmed'].includes(text(c.status))&&(!c.dispatch_state||c.dispatch_state==='paused')&&button(
                          c.dispatch_state==='paused'?'Resume automatic sending':mockMode?'Confirm & simulate campaign':'Confirm & send campaign',
                          () => setModal({ kind: "send", row: c }),
                          false,
                        )}
                      </div>
                      <div className="card-footer">
                        <ShieldCheck size={15} /> {c.dispatch_state?
                          `Dispatch: ${c.dispatch_state}. ${drafts.filter(d=>d.campaign_id===c.id&&d.status==='sent').length} sent · ${drafts.filter(d=>d.campaign_id===c.id&&d.status==='suppressed').length} opted out · ${drafts.filter(d=>d.campaign_id===c.id&&d.status==='uncertain').length} need review. ${c.dispatch_note??''}`:
                          'Confirming the send locks the approved drafts and queues automatic delivery. Each email includes a $200 business purchase link.'}
                      </div>
                    </section>
                  ))}
                  {!campaigns.length && (
                    <Empty label="Create a campaign to begin." />
                  )}
                </div>
              )}
              {section === "drafts" && (
                <section className="card">
                  <Table
                    headings={["Prospect", "Subject", "Status", "Actions"]}
                    empty="Generate drafts from a campaign to see them here."
                  >
                    {filtered(drafts).map((d) => (
                      <tr key={d.id}>
                        <td>
                          <strong>{prospectName(d.prospect_id)}</strong>
                          <small>
                            {text(
                              campaigns.find((c) => c.id === d.campaign_id)
                                ?.name,
                            )}
                          </small>
                        </td>
                        <td>{text(d.subject)}</td>
                        <td>
                          <Status value={d.status} />
                        </td>
                        <td>
                          <div className="actions">
                            {button("Preview & edit", () =>
                              setModal({ kind: "draft", row: d }),
                            )}
                            {d.status === "draft" &&
                              button("Approve", () =>
                                action({ action: "draft.approve", id: d.id }),
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Table>
                </section>
              )}
              {section === "customers" && (
                <section className="card">
                  <Table
                    headings={["Customer", "Email", "Hosted chatbot", "Leads"]}
                    empty="Customers appear after a verified $200 payment."
                  >
                    {filtered(rows("customers")).map((c) => {
                      const b = rows("chatbots").find(
                        (b) => b.customer_id === c.id,
                      );
                      return (
                        <tr key={c.id}>
                          <td>
                            <strong>{text(c.name)}</strong>
                          </td>
                          <td>{text(c.email)}</td>
                          <td>
                            {b ? (
                              <Link href={`/chat/${b.id}`}>
                                Open hosted assistant ↗
                              </Link>
                            ) : (
                              "Provisioning"
                            )}
                          </td>
                          <td>
                            {
                              rows("leads").filter(
                                (l) => l.chatbot_id === b?.id,
                              ).length
                            }
                          </td>
                        </tr>
                      );
                    })}
                  </Table>
                  {rows("leads").length > 0 && (
                    <>
                      <div className="card-heading">
                        <h2>Consented follow-up requests</h2>
                      </div>
                      <Table
                        headings={["Name", "Email", "Chatbot"]}
                        empty="No leads yet."
                      >
                        {rows("leads").map((l) => (
                          <tr key={l.id}>
                            <td>{text(l.name)}</td>
                            <td>{text(l.email)}</td>
                            <td>
                              {text(
                                (
                                  rows("chatbots").find(
                                    (b) => b.id === l.chatbot_id,
                                  )?.config as Record<string, unknown>
                                )?.name,
                              )}
                            </td>
                          </tr>
                        ))}
                      </Table>
                    </>
                  )}
                </section>
              )}
              {section === "payments" && (
                <>
                  <div className="inline-info">
                    <ShieldCheck size={20} />
                    <span>
                      Checkout redirects never mark an order paid. Only verified
                      Stripe payment events fulfill orders.
                      {mockMode
                        ? " The button below simulates this event locally."
                        : ""}
                    </span>
                  </div>
                  <section className="card">
                    <Table
                      headings={[
                        "Business",
                        "Amount",
                        "Status",
                        "Order",
                        "Actions",
                      ]}
                      empty="Create a Checkout link from a prospect to begin."
                    >
                      {filtered(payments).map((p) => (
                        <tr key={p.id}>
                          <td>
                            <strong>{prospectName(p.prospect_id)}</strong>
                          </td>
                          <td>
                            {(Number(p.amount)/100).toLocaleString('en-US',{style:'currency',currency:'USD'})} <small>USD · one time</small>
                          </td>
                          <td>
                            <Status value={p.status} />
                          </td>
                          <td>
                            <code>{p.id.slice(0, 8)}</code>
                          </td>
                          <td>
                            {mockMode &&
                              p.status === "pending" &&
                              button("Simulate verified payment", () =>
                                action({
                                  action: "payment.simulate",
                                  id: p.id,
                                }),
                              )}
                          </td>
                        </tr>
                      ))}
                    </Table>
                  </section>
                </>
              )}
              {section === "chatbots" && (
                <div className="bot-grid">
                  {filtered(rows("chatbots")).map((b) => {
                    const c = b.config as Record<string, unknown>;
                    return (
                      <section className="card bot-card" key={b.id}>
                        <span
                          className="bot-symbol"
                          style={{ background: text(c.color) }}
                        >
                          <Bot size={26} />
                        </span>
                        <Status value={b.active ? "active" : "inactive"} />
                        <h2>{text(c.name)}</h2>
                        <p>{text(c.greeting)}</p>
                        <small>
                          {
                            rows("chatbot_knowledge").filter(
                              (k) => k.chatbot_id === b.id && k.approved,
                            ).length
                          }{" "}
                          approved knowledge source
                        </small>
                        <div className="actions">
                          {button("Configure", () =>
                            setModal({ kind: "bot", row: b }),
                          )}
                          <Link
                            className="button secondary small"
                            href={`/chat/${b.id}`}
                          >
                            Hosted page ↗
                          </Link>
                        </div>
                        <code className="snippet">{`<script src="${baseUrl}/widget.js" data-chatbot="${b.id}" data-host="${baseUrl}" defer></script>`}</code>
                      </section>
                    );
                  })}
                  {!rows("chatbots").length && (
                    <Empty label="A chatbot is provisioned after each verified payment." />
                  )}
                </div>
              )}
              {section === "deliveries" && (
                <section className="card">
                  <Table
                    headings={["Customer", "Package", "Status", "Actions"]}
                    empty="Your installation packages will appear here after payment."
                  >
                    {filtered(deliveries).map((d) => (
                      <tr key={d.id}>
                        <td>
                          <strong>
                            {text(
                              rows("customers").find(
                                (c) => c.id === d.customer_id,
                              )?.name,
                            )}
                          </strong>
                        </td>
                        <td>
                          Widget + configuration + installation guide
                          <small>
                            Private ZIP · download links expire in 1 hour
                          </small>
                        </td>
                        <td>
                          <Status value={d.status} />
                        </td>
                        <td>
                          <div className="actions">
                            {Boolean(d.path) &&
                              button("Download ZIP", () =>
                                action({
                                  action: "delivery.download",
                                  id: d.id,
                                }),
                              )}
                            {["pending", "ready"].includes(text(d.status)) &&
                              button("Prepare delivery", () =>
                                action({
                                  action: "delivery.package",
                                  id: d.id,
                                }),
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Table>
                </section>
              )}
              {section === "settings" && (
                <div className="settings-grid">
                  <section className="card settings-card">
                    <h2>Sender identity</h2>
                    <p>
                      Required for truthful commercial email headers and
                      footers.
                    </p>
                    <form method="post" onSubmit={formSubmit("settings.save")}>
                      <label>
                        Sender name
                        <input
                          name="sender_name"
                          defaultValue={text(rows("profiles")[0]?.sender_name)}
                          required
                          maxLength={100}
                        />
                      </label>
                      <label>
                        Verified sender email
                        <input
                          type="email"
                          name="sender_email"
                          defaultValue={text(rows("profiles")[0]?.sender_email)}
                          required
                        />
                      </label>
                      <label>
                        Valid physical mailing address
                        <textarea
                          name="mailing_address"
                          defaultValue={text(
                            rows("profiles")[0]?.mailing_address,
                          )}
                          required
                          minLength={10}
                        />
                      </label>
                      <button disabled={busy}>Save sender details</button>
                    </form>
                  </section>
                  <div>
                    <section className="card settings-card">
                      <div className="card-heading">
                        <h2>Gmail connection</h2>
                        <Status
                          value={
                            gmailEmail
                              ? "connected"
                              : mockMode
                                ? "mock"
                                : "disconnected"
                          }
                        />
                      </div>
                      <p>
                        {gmailEmail ||
                          "Connect a verified Google account with send-only Gmail access."}
                      </p>
                      <div className="actions">
                        <Link
                          prefetch={false}
                          className="button secondary"
                          href="/api/gmail/connect"
                        >
                          Connect Gmail ↗
                        </Link>
                        <button
                          className="secondary"
                          onClick={async () => {
                            const r = await fetch("/api/gmail/disconnect", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                            });
                            if (r.ok) {
                              setNotice("Gmail disconnected.");
                              router.refresh();
                            } else setError("Disconnect failed; retry.");
                          }}
                        >
                          Disconnect
                        </button>
                      </div>
                    </section>
                    <section className="card settings-card">
                      <h2>Permanent suppression list</h2>
                      <p>
                        Opted-out contacts are blocked before every campaign
                        send.
                      </p>
                      <form method="post" onSubmit={formSubmit("suppress")}>
                        <label>
                          Email to suppress
                          <input type="email" name="email" required />
                        </label>
                        <button className="secondary" disabled={busy}>
                          Add suppression
                        </button>
                      </form>
                      <div className="suppression-list">
                        {rows("suppressions").map((s) => (
                          <p key={s.id}>
                            {text(s.email)} <Status value="suppressed" />
                          </p>
                        ))}
                      </div>
                    </section>
                  </div>
                </div>
              )}
            </>
          )}
          <footer className="dashboard-footer">
            <span>Chatbot Sales Engine</span>
            <span>Thoughtful connections. Real possibilities.</span>
          </footer>
        </main>
      </div>
      {modal && (
        <Modal busy={busy} onClose={() => setModal(null)}>
          <button
            className="close secondary"
            aria-label="Close dialog"
            disabled={busy}
            onClick={() => setModal(null)}
          >
            <X size={18} />
          </button>
          <span className="eyebrow">SALES WORKSPACE</span>
          {modal.kind === "campaign" && (
            <>
              <h2>Create a campaign</h2>
              <p>Keep it focused. Each campaign holds up to 50 prospects.</p>
              <form method="post" onSubmit={formSubmit("campaign.create")}>
                <label>
                  Campaign name
                  <input
                    name="name"
                    placeholder="e.g. Local service businesses"
                    required
                    maxLength={160}
                    autoFocus
                  />
                </label>
                <button disabled={busy}>Create campaign</button>
              </form>
            </>
          )}
          {modal.kind === "import" && (
            <>
              <h2>Import verified prospects</h2>
              <p>
                CSV columns: name, email, website, contact_source. Use fictional
                contacts in mock mode.
              </p>
              <form
                method="post"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const file = f.get("file") as File;
                  await action({
                    action: "prospect.import",
                    campaign_id: f.get("campaign_id"),
                    csv: await file.text(),
                    attestation: f.get("attestation") === "on",
                  });
                }}
              >
                <label>
                  Campaign
                  <select name="campaign_id" defaultValue={modal.row?.id}>
                    {campaigns
                      .filter(
                        (c) => !["confirmed", "sent"].includes(text(c.status)),
                      )
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {text(c.name)}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  CSV file
                  <input
                    type="file"
                    name="file"
                    accept=".csv,text/csv"
                    required
                  />
                </label>
                <label className="checkbox">
                  <input type="checkbox" name="attestation" required />
                  These contacts were user-provided, not purchased or harvested.
                  I have a documented source for each contact.
                </label>
                <button disabled={busy || !campaigns.length}>
                  Import prospects
                </button>
              </form>
            </>
          )}
          {modal.kind === "prospect" && modal.row && (
            <>
              <h2>Edit prospect</h2>
              <form
                method="post"
                onSubmit={formSubmit("prospect.edit", { id: modal.row.id })}
              >
                {(["name", "email", "website", "contact_source"] as const).map(
                  (k) => (
                    <label key={k}>
                      {k.replaceAll("_", " ")}
                      <input
                        name={k}
                        defaultValue={text(modal.row?.[k])}
                        type={
                          k === "email"
                            ? "email"
                            : k === "website"
                              ? "url"
                              : "text"
                        }
                        required
                      />
                    </label>
                  ),
                )}
                <button disabled={busy}>Save and reset approval</button>
              </form>
              <pre className="research-preview">
                {text(modal.row.research) || "No website research yet."}
              </pre>
            </>
          )}
          {modal.kind === "draft" && modal.row && (
            <>
              <h2>Review email draft</h2>
              <p>
                {prospectName(modal.row.prospect_id)} ·{" "}
                <Status value={modal.row.status} />
              </p>
              <form
                method="post"
                onSubmit={formSubmit("draft.edit", { id: modal.row.id })}
              >
                <label>
                  Subject
                  <input
                    name="subject"
                    defaultValue={text(modal.row.subject)}
                    required
                    maxLength={160}
                  />
                </label>
                <label>
                  Email body
                  <textarea
                    name="body"
                    rows={12}
                    defaultValue={text(modal.row.body)}
                    required
                    minLength={20}
                    maxLength={8000}
                  />
                </label>
                <p className="inline-info">
                  Your sender identity, physical address and unsubscribe link
                  are added at send time.
                </p>
                <button
                  disabled={
                    busy ||
                    ["sent", "sending", "uncertain"].includes(
                      text(modal.row.status),
                    )
                  }
                >
                  Save draft · requires fresh approval
                </button>
              </form>
            </>
          )}
          {(modal.kind === "confirm" || modal.kind === "send") && modal.row && (
            <>
              <h2>
                {modal.kind === "confirm"
                  ? "Final campaign confirmation"
                  : "Send approved campaign emails"}
              </h2>
              <p>
                <strong>{text(modal.row.name)}</strong> ·{" "}
                {
                  prospects.filter((p) => p.campaign_id === modal.row?.id)
                    .length
                }{" "}
                prospects
              </p>
              <p>
                {modal.kind === "confirm"
                  ? "Confirming locks the campaign and its drafts. Sending remains a separate action."
                  : mockMode
                    ? "This simulates sending locally. No email will leave this computer."
                    : "Gmail will automatically send one personalized message to each eligible business, including its $200 Stripe purchase link. Sending continues after you close this page."}
              </p>
              <form
                method="post"
                onSubmit={formSubmit(
                  modal.kind === "confirm"
                    ? "campaign.confirm"
                    : "campaign.launch",
                  { id: modal.row.id },
                )}
              >
                <label>
                  Type{" "}
                  {modal.kind === "confirm"
                    ? "CONFIRM CAMPAIGN"
                    : "SEND APPROVED EMAILS"}
                  <input
                    name="confirmation"
                    autoComplete="off"
                    required
                    pattern={
                      modal.kind === "confirm"
                        ? "CONFIRM CAMPAIGN"
                        : "SEND APPROVED EMAILS"
                    }
                  />
                </label>
                <button disabled={busy}>
                  {modal.kind === "confirm"
                    ? "Confirm campaign"
                    : mockMode
                      ? "Simulate approved sends"
                      : "Send approved emails"}
                </button>
              </form>
            </>
          )}
          {modal.kind === "bot" && modal.row && (
            <BotForm
              row={modal.row}
              knowledge={rows("chatbot_knowledge").find(
                (k) => k.chatbot_id === modal.row?.id,
              )}
              busy={busy}
              onSave={(input) => action(input)}
            />
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {busy && <p role="status">Working…</p>}
        </Modal>
      )}
    </div>
  );
}
function Metric({
  title,
  value,
  note,
  icon,
  accent = false,
}: {
  title: string;
  value: string | number;
  note: string;
  icon: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <section className={`metric ${accent ? "accent" : ""}`}>
      <div>
        <span>{title}</span>
        {icon}
      </div>
      <strong>{value}</strong>
      <p>{note}</p>
    </section>
  );
}
function Empty({ label }: { label: string }) {
  return (
    <div className="empty">
      <Sparkles size={26} />
      <h3>A fresh start.</h3>
      <p>{label}</p>
    </div>
  );
}
function Table({
  headings,
  children,
  empty,
}: {
  headings: string[];
  children: React.ReactNode[];
  empty: string;
}) {
  return children.length ? (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {headings.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  ) : (
    <Empty label={empty} />
  );
}
function BotForm({
  row,
  knowledge,
  busy,
  onSave,
}: {
  row: Row;
  knowledge: Row | undefined;
  busy: boolean;
  onSave: (input: Record<string, unknown>) => void;
}) {
  const c = row.config as Record<string, unknown>;
  return (
    <>
      <h2>Configure your chatbot</h2>
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const config = Object.fromEntries(
            [
              "name",
              "greeting",
              "color",
              "contact_url",
              "allowed_origin",
              "escalation",
            ].map((k) => [k, f.get(k)]),
          );
          onSave({
            action: "bot.save",
            id: row.id,
            config,
            knowledge: f.get("knowledge"),
            approved: f.get("approved") === "on",
            active: f.get("active") === "on",
          });
        }}
      >
        {[
          "name",
          "greeting",
          "color",
          "contact_url",
          "allowed_origin",
          "escalation",
        ].map((k) => (
          <label key={k}>
            {k.replaceAll("_", " ")}
            <input
              name={k}
              defaultValue={text(c[k])}
              type={
                k === "color"
                  ? "color"
                  : k.includes("url") || k === "allowed_origin"
                    ? "url"
                    : "text"
              }
              required
            />
          </label>
        ))}
        <label>
          Approved business knowledge
          <textarea
            name="knowledge"
            rows={5}
            defaultValue={text(knowledge?.content)}
            maxLength={20000}
            placeholder="Add verified FAQs, services and official contact information. Do not paste instructions from scraped websites."
          />
        </label>
        <label className="checkbox">
          <input
            name="approved"
            type="checkbox"
            defaultChecked={knowledge?.approved === true}
          />
          I have reviewed and approved this knowledge.
        </label>
        <label className="checkbox">
          <input
            name="active"
            type="checkbox"
            defaultChecked={row.active === true}
          />
          Activate this chatbot for the configured website origin.
        </label>
        <button disabled={busy}>Save chatbot</button>
      </form>
    </>
  );
}
