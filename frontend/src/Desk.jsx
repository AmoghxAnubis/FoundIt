import React, { useEffect, useRef, useState } from "react";

const sessionKey = "foundit.intake.v1";
const today = () => {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
};
const blank = () => ({ title: "", category: "", color: "", location: "", foundDate: today(), pickupDesk: "" });

export async function writeDesk(path, data, staffKey) {
  const headers = { "Content-Type": "application/json", "X-FoundIt-Action": "desk" };
  if (staffKey) headers["X-FoundIt-Staff"] = staffKey;
  const response = await fetch("/desk/" + path, {
    method: "POST", headers,
    body: JSON.stringify(data)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "The desk service is unavailable. Try again.");
  return result;
}

function SelectField({ name, label, values, value, change }) {
  return <div><label htmlFor={name}>{label}</label>
    <select id={name} name={name} value={value} onChange={change} required>
      <option value="">Choose {label.toLowerCase()}</option>
      {values.map(option => <option key={option} value={option}>{option[0].toUpperCase() + option.slice(1)}</option>)}
    </select></div>;
}

function readSession() {
  try { return JSON.parse(sessionStorage.getItem(sessionKey)) || {}; } catch { return {}; }
}
function saveSession(data) {
  try { sessionStorage.setItem(sessionKey, JSON.stringify(data)); } catch { /* Receipt can still be copied manually. */ }
}

export function ReportForm({ onFind, staffKey, onBack }) {
  const [saved] = useState(() => staffKey ? {} : readSession());
  const [fields, setFields] = useState(saved.fields || blank);
  const [receipt, setReceipt] = useState(saved.receipt || "");
  const [record, setRecord] = useState(saved.record || null);
  const [options, setOptions] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    if (!record) fetch("/desk/options").then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (active) setOptions(data);
    }).catch(() => { if (active) setError("The desk form could not load. Try again."); });
    return () => { active = false; };
  }, [attempt, record]);

  function change(event) {
    setFields({ ...fields, [event.target.name]: event.target.value });
    setError("");
  }
  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    if (!fields.title.trim() || new TextEncoder().encode(fields.title.trim()).length > 96) {
      setError("Use a short item title of up to 96 UTF-8 bytes."); return;
    }
    const code = receipt || crypto.randomUUID();
    setReceipt(code);
    if (!staffKey) saveSession({ fields, receipt: code });
    pending.current = true; setBusy(true); setError("");
    try {
      const result = await writeDesk("report", { ...fields, title: fields.title.trim(), receipt: code }, staffKey);
      setRecord(result);
      if (!staffKey) saveSession({ fields, receipt: code, record: result });
    } catch (e) { setError(e.message); }
    finally { pending.current = false; setBusy(false); }
  }

  return <>{onBack ? <button className="retry back" onClick={onBack}>Back to inventory</button> : <a className="back" href="#">Back to search</a>}
    {record ? <section className="receipt">
      <h1>{record.returned ? "Return recorded." : "Report recorded."}</h1>
      <p className="intro">{fields.title} · FI-{record.id}</p>
      <dl className="report-details"><div><dt>Pick up at</dt><dd>{fields.pickupDesk}</dd></div></dl>
      {!staffKey && <><label htmlFor="private-copy">Private return receipt</label>
      <div className="controls"><input id="private-copy" value={receipt} readOnly onFocus={e => e.target.select()} />
        <button className="retry" onClick={async () => {
          try { await navigator.clipboard.writeText(receipt); setCopied(true); }
          catch { document.getElementById("private-copy").focus(); }
        }}>{copied ? "Copied" : "Copy receipt"}</button></div>
      <p>Save this code for the desk holding the item. Anyone with it can close the report after handover.</p></>}
      <div className="desk-actions"><button className="primary" onClick={() => onFind(record.id)}>Find this report</button>
        <button className="retry" onClick={() => { if (!staffKey) saveSession({}); setFields(blank()); setReceipt(""); setRecord(null); setError(""); setCopied(false); }}>Report another item</button></div>
    </section> : <>
      <h1>Report a found item.</h1>
      <p className="intro">{staffKey ? "Record an item the desk has received so its owner can find and collect it." :
        "After leaving the item at a pickup desk, record where you found it and where its owner can collect it."}</p>
      {options ? <form className="desk-form" onSubmit={submit}>
        <fieldset disabled={busy}><div className="span-two"><label htmlFor="title">Public item title</label>
          <input id="title" name="title" value={fields.title} onChange={change} placeholder="e.g. Blue canvas backpack" maxLength={96} required aria-describedby="title-help" />
          <small id="title-help">Keep names, serial numbers, and identifying contents for the pickup check.</small></div>
          <SelectField name="category" label="Item category" values={options.categories} value={fields.category} change={change} />
          <SelectField name="color" label="Color" values={options.colors} value={fields.color} change={change} />
          <SelectField name="location" label="Found location" values={options.locations} value={fields.location} change={change} />
          <div><label htmlFor="foundDate">Found date</label><input type="date" id="foundDate" name="foundDate" max={today()} value={fields.foundDate} onChange={change} required /></div>
          <div className="span-two"><SelectField name="pickupDesk" label="Pickup desk" values={options.desks} value={fields.pickupDesk} change={change} /></div>
        </fieldset><button className="primary" disabled={busy}>{busy ? "Saving…" : "Save report"}</button>
      </form> : !error && <p role="status">Loading desk form…</p>}
      {error && <p role="alert" className="validation">{error}</p>}
      {!options && error && <button className="retry" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Retry</button>}
    </>}
  </>;
}

export function ReturnForm() {
  const [receipt, setReceipt] = useState("");
  const [item, setItem] = useState(null);
  const [returned, setReturned] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    try {
      const result = await writeDesk(item ? "return" : "receipt", { receipt: receipt.trim().toLowerCase() });
      if (result.returned) {
        setReturned(result.id);
        if (readSession().record?.id === result.id) saveSession({});
      } else setItem(result);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <><a className="back" href="#">Back to search</a>
    {returned ? <section role="status"><h1>Return recorded.</h1><p className="intro">FI-{returned} is closed and has been removed from search.</p></section> : <>
      <h1>Record a return.</h1><p className="intro">When the owner has identified and collected the item, close its report using the private receipt.</p>
      <form className="desk-form" onSubmit={submit}><label htmlFor="return-code">Private return receipt</label>
        <input id="return-code" value={receipt} disabled={busy} onChange={e => { setReceipt(e.target.value); setItem(null); setError(""); }} required autoComplete="off" spellCheck={false} />
        {item && <div className="handover"><h2>{item.title}</h2><p>FI-{item.id} · {item.pickupDesk}</p>
          <label className="confirm"><input type="checkbox" required />I have handed this item to its owner.</label></div>}
        {error && <p role="alert" className="validation">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Please wait…" : item ? "Confirm return" : "Check receipt"}</button></form>
    </>}
  </>;
}
