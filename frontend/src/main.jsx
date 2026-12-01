import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Icon } from "./Icons";
import { ReportForm, ReturnForm } from "./Desk";
import { Staff } from "./Staff";
import "./styles.css";

const examples = [
  ["Earbuds near canteen", "Canteen", "black earbuds near canteen", "earbuds"],
  ["Earbuds near library", "Library", "black earbuds near library", "earbuds"],
  ["Bottle near gym", "Bottle near gym", "blue water bottle near gym", "bottle"]
];
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });
const emptyFeedback = {
  item_unrecognized: ["What did you lose?", "Try an item name such as earbuds, keys, or a wallet. You can keep the color and location in your description."],
  returned: ["This item has been returned", "The pickup desk has closed this report."],
  unknown_reference: ["Reference not found", "Check the FI number on the report, or search using an item description."],
  empty: ["No matches found", "There are no available reports matching this search. If the item was lost recently, check with the nearest pickup desk."]
};

function ResultCard({ match }) {
  return <li className="card">
    <div className="item-icon"><Icon name={match.category === "water bottle" ? "bottle" : match.category} size={26} /></div>
    <div className="card-content">
      <div className="report-id">FI-{match.id}{match.sample && " · Sample report"}</div>
      <h3>{match.title}</h3>
      <p className="location"><Icon name="pin" size={15} />Found at {match.location}</p>
      <ul className="tags" aria-label="Matching details">{match.reasons.map(reason =>
        <li key={reason}><Icon name="check" size={13} />{reason}</li>)}</ul>
      {match.foundDate && match.pickupDesk && <dl className="report-details">
        <div><dt>Found on</dt><dd><time dateTime={match.foundDate}>{dateFormat.format(new Date(match.foundDate))}</time></dd></div>
        <div><dt>Pick up at</dt><dd>{match.pickupDesk}</dd></div>
      </dl>}
      {!match.sample && <p className="pickup-note">At the desk, give reference FI-{match.id} and describe a detail only the owner would know.</p>}
    </div>
  </li>;
}

function App() {
  const [query, setQuery] = useState("");
  const [state, setState] = useState("start");
  const [error, setError] = useState("");
  const [matches, setMatches] = useState([]);
  const [route, setRoute] = useState(window.location.hash);
  const [mode, setMode] = useState(null);
  useEffect(() => {
    fetch("/desk/mode").then(response => response.json()).then(data => setMode(data.mode)).catch(() => {});
  }, [route]);
  useEffect(() => {
    const changed = () => { setRoute(window.location.hash); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  const field = useRef(null);
  const pending = useRef(false);
  const submitted = useRef("");
  const loading = state === "loading";
  const feedback = emptyFeedback[state];
  const count = matches.length + (matches.length === 1 ? " result" : " results");

  function invalid(message) {
    setError(message);
    setState("invalid");
    field.current?.focus();
  }

  async function search(description) {
    if (pending.current) return;
    setQuery(description);
    if (new TextEncoder().encode(description).length > 120) return invalid("Shorten your description");
    if (!/[a-z0-9]/i.test(description)) return invalid("Enter an item description");
    pending.current = true;
    submitted.current = description;
    setError("");
    setState("loading");
    try {
      const response = await fetch("/match", {
        method: "POST", headers: { "Content-Type": "text/plain; charset=utf-8" }, body: description
      });
      if (response.status === 400 || response.status === 413) {
        invalid(response.status === 413 ? "Shorten your description" : "Enter an item description");
        return;
      }
      if (!response.ok) throw new Error("Request failed");
      const data = await response.json();
      if (!Array.isArray(data.matches)) throw new Error("Invalid response");
      setMatches(data.matches);
      if (data.matches.length) setState("results");
      else setState(Object.hasOwn(emptyFeedback, data.emptyReason) ? data.emptyReason : "empty");
    } catch {
      setState("unavailable");
    } finally {
      pending.current = false;
    }
  }

  function findReport(id) {
    window.location.hash = "";
    search("FI-" + id);
  }

  return <>
    <header><div className="container bar">
      <div className="brand"><img src="/foundit.svg" width="30" height="30" alt="" />FoundIt</div>
      <span className="campus"><Icon name="campus" size={18} />{mode === "demo" ? "Campus demo" : "Campus lost property"}</span>
    </div></header>
    <main className="container">
      {route === "#staff" || (mode === "pilot" && ["#report", "#return"].includes(route)) ? <Staff onFind={findReport} /> :
       mode === "demo" && route === "#report" ? <ReportForm onFind={findReport} /> :
       mode === "demo" && route === "#return" ? <ReturnForm /> : <>
      <h1>Find a lost item.</h1>
      <p className="intro">Describe it and where you last saw it, or enter a report reference.</p>
      <form onSubmit={event => { event.preventDefault(); search(query); }}>
        <label htmlFor="description">Item description</label>
        <div className="controls">
          <div className="field"><Icon name="search" />
            <input id="description" ref={field} value={query} autoComplete="off" readOnly={loading}
              aria-invalid={Boolean(error)} aria-describedby={error ? "validation" : undefined}
              placeholder="e.g. black earbuds near canteen"
              onChange={event => { setQuery(event.target.value); setError(""); setState("start"); }} />
          </div>
          <button className="primary" disabled={loading}>Search</button>
        </div>
        {error && <p id="validation" className="validation">{error}</p>}
      </form>
      {mode === "demo" && <div className="examples" role="group" aria-label="Example searches">
        {examples.map(([long, short, text, icon]) =>
          <button key={text} disabled={loading} onClick={() => search(text)}>
            <Icon name={icon} size={16} /><span className="wide">{long}</span><span className="narrow">{short}</span>
          </button>)}
      </div>}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {feedback ? feedback.join(" ") : { loading: "Searching…", results: count, invalid: error, unavailable: "Search is unavailable" }[state]}
      </div>
      {state === "results" && <section aria-labelledby="matches" className="results">
        <div className="results-header"><h2 id="matches">Possible matches</h2><span>{count}</span></div>
        <ol className="cards">{matches.map(match => <ResultCard key={match.id} match={match} />)}</ol>
      </section>}
      {loading && <p className="feedback">Searching…</p>}
      {feedback && <section className="feedback"><h2>{feedback[0]}</h2><p>{feedback[1]}</p></section>}
      {state === "unavailable" && <section className="feedback"><h2>Search is unavailable</h2>
        <button className="retry" onClick={() => search(submitted.current)}>Retry</button></section>}
      <nav className="desk-links" aria-label="Found property">
        {mode === "demo" ? <><a href="#report">Report a found item</a><a href="#return">Record a return</a></> :
          <a href="#staff">Pickup desk staff</a>}
      </nav>
      </>}
    </main>
  </>;
}

createRoot(document.getElementById("root")).render(<App />);
