import React, { useState } from "react";
import { ReportForm, writeDesk } from "./Desk";

export function Staff({ onFind }) {
  const [draftKey, setDraftKey] = useState("");
  const [key, setKey] = useState("");
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState({ status: "available", reports: [], reference: null });
  const [reference, setReference] = useState("");
  const [handover, setHandover] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load(status, { before, id, access = key } = {}) {
    setBusy(true);
    setError("");
    try {
      const { reports } = await writeDesk("inventory", { status, before, reference: id }, access);
      setView(previous => ({
        status, reference: id ?? null, reports: before ? [...previous.reports, ...reports] : reports,
        cursor: reports.length === 20 ? reports.at(-1).id : null
      }));
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally { setBusy(false); }
  }

  async function unlock(event) {
    event.preventDefault();
    const access = draftKey.trim();
    if (await load("available", { access })) {
      setKey(access);
      setDraftKey("");
    }
  }

  async function findReference(event) {
    event.preventDefault();
    const match = /^(?:FI-)?([1-9][0-9]{0,9})$/i.exec(reference.trim());
    if (!match) {
      setError("Enter a reference such as FI-12.");
      return;
    }
    setNotice("");
    await load(view.status, { id: Number(match[1]) });
  }

  async function confirmReturn(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await writeDesk("return-by-id", { id: handover.id }, key);
      setNotice(`Return recorded for FI-${handover.id}.`);
      setView(previous => ({ ...previous, reports: previous.reports.filter(report => report.id !== handover.id) }));
      setHandover(null);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  if (adding) return <ReportForm staffKey={key} onFind={onFind} onBack={() => {
    setAdding(false);
    setReference("");
    load("available");
  }} />;

  return <>
    <a className="back" href="#">Back to search</a>
    <h1>Pickup desk.</h1>
    {!key ? <>
      <p className="intro">Enter the staff access key to manage found property.</p>
      <form className="desk-form" onSubmit={unlock}>
        <label htmlFor="staff-key">Staff access key</label>
        <input type="password" id="staff-key" value={draftKey} onChange={event => setDraftKey(event.target.value)}
          autoComplete="off" required disabled={busy} />
        <button className="primary" disabled={busy}>{busy ? "Checking…" : "Open inventory"}</button>
      </form>
    </> : <>
      <div className="desk-actions">
        <button className="primary" disabled={busy} onClick={() => setAdding(true)}>Report a found item</button>
        <button className="retry" disabled={busy} onClick={() => {
          setKey(""); setHandover(null); setReference(""); setNotice(""); setError("");
          setView({ status: "available", reference: null, reports: [] });
        }}>Lock desk</button>
      </div>
      {handover ? <form className="desk-form" onSubmit={confirmReturn}>
        <h2>Record return for FI-{handover.id}</h2>
        <p>{handover.title} · {handover.pickupDesk}</p>
        <label className="confirm"><input type="checkbox" required />I verified ownership and handed this item to its owner.</label>
        <div className="desk-actions">
          <button className="primary" disabled={busy}>Confirm return</button>
          <button type="button" className="retry" disabled={busy} onClick={() => { setHandover(null); setError(""); }}>Cancel</button>
        </div>
      </form> : <section className="results" aria-labelledby="inventory">
        <h2 id="inventory">Inventory</h2>
        <div className="desk-actions" role="group" aria-label="Report status">
          {["available", "returned"].map(status => <button key={status} className="retry" disabled={busy}
            aria-pressed={view.status === status} onClick={() => { setReference(""); setNotice(""); load(status); }}>
            {status === "available" ? "Available" : "Returned"}
          </button>)}
        </div>
        <form className="reference-filter" onSubmit={findReference}>
          <label htmlFor="staff-reference">Report reference</label>
          <div className="controls">
            <input id="staff-reference" value={reference} onChange={event => setReference(event.target.value)} placeholder="FI-12" required />
            <button className="retry" disabled={busy}>Find reference</button>
          </div>
        </form>
        <p role="status" className="inventory-status">{busy ? "Loading inventory…" : notice}</p>
        {!busy && !view.reports.length && <p>{view.reference && !notice ? `No report has reference FI-${view.reference}.` : !view.reference && `No ${view.status} reports.`}</p>}
        <ul className="cards">{view.reports.map(report => <li key={report.id} className="card">
          <div className="card-content">
            <div className="report-id">FI-{report.id} · {report.returned ? "Returned" : "Available"}</div><h3>{report.title}</h3>
            <p className="location">Found at {report.location} on <time dateTime={report.foundDate}>{report.foundDate}</time></p>
            <p>{report.pickupDesk}</p>
            {!report.returned && <button className="retry" disabled={busy} onClick={() => {
              setHandover(report); setError("");
            }}>Record return</button>}
          </div>
        </li>)}</ul>
        {view.cursor && <button className="retry" disabled={busy}
          onClick={() => load(view.status, { before: view.cursor })}>Load older reports</button>}
      </section>}
    </>}
    {error && <p role="alert" className="validation">{error}</p>}
  </>;
}
