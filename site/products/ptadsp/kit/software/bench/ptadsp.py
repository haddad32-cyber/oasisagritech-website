"""PTADSP v12 group surveillance replay bench. Python 3.10+, standard library."""
import argparse
import csv
import hashlib
import json
import math
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
import sqlite3
import uuid

VERSION = "bench-flags-1.0.0"
FIELDS = "timestamp device_id group_id thermal_flag behavior_flag temperature_c relative_humidity_pct sensor_ok calibration_ok".split()
SCENARIOS = ("Normal", "Persistent dual signal", "Hot and humid", "Thermal signal only", "Sensor failure", "Calibration expired", "Missing minute")
FINGERPRINT = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()


def stamp(t):
    return t.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def fixture(name):
    if name not in SCENARIOS:
        raise ValueError("Unknown scenario")
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for minute in range(61):
        if name == "Missing minute" and minute == 30:
            continue
        hot = name == "Hot and humid"
        yield dict(zip(FIELDS, (stamp(start + timedelta(minutes=minute)), "EG-FARM-T001",
            "EG-GROUP-G001", int(name != "Normal"), int(name not in ("Normal", "Thermal signal only")),
            33 if hot else 25, 75 if hot else 55, int(name != "Sensor failure" or minute != 30),
            int(name != "Calibration expired" or minute < 30))))


def parse(row):
    if set(row) != set(FIELDS) or any(v is None for v in row.values()):
        raise ValueError("Expected exactly the columns in sample.csv")
    t = datetime.fromisoformat(str(row["timestamp"]).replace("Z", "+00:00"))
    if t.tzinfo is None or t.microsecond or t.second:
        raise ValueError("Timestamp must include timezone and fall on a whole minute")
    r = dict(row, timestamp=stamp(t))
    for k, prefix in (("device_id", "EG-FARM-"), ("group_id", "EG-GROUP-")):
        if not re.fullmatch(prefix + "[A-Z0-9]{4}", r[k]):
            raise ValueError("Invalid " + k)
    for k in ("sensor_ok", "calibration_ok", "thermal_flag", "behavior_flag"):
        if str(r[k]) not in ("0", "1"):
            raise ValueError(k + " must be 0 or 1")
        r[k] = int(r[k])
    for k, low, high in (("temperature_c", -60, 100), ("relative_humidity_pct", 0, 100)):
        r[k] = float(r[k])
        if not math.isfinite(r[k]) or not low <= r[k] <= high:
            raise ValueError(k + " outside bench input range")
    return t, r


def connect(path):
    db = sqlite3.connect(path)
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript("""
        CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, label TEXT, created TEXT, digest TEXT UNIQUE);
        CREATE TABLE IF NOT EXISTS events(run INTEGER REFERENCES runs, seq INTEGER, payload TEXT,
                                         PRIMARY KEY(run,seq));
        CREATE TABLE IF NOT EXISTS reviews(run INTEGER REFERENCES runs, seq INTEGER, created TEXT, disposition TEXT,
                                          PRIMARY KEY(run,seq), FOREIGN KEY(run,seq) REFERENCES events);
    """)
    return db


def replay(db, label, inputs):
    states, events, normalized = {}, [], []
    for line, raw in enumerate(inputs, 2):
        try:
            t, r = parse(raw)
        except (ValueError, TypeError, OverflowError) as exc:
            raise ValueError(f"Row {line}: {exc}") from exc
        key = (r["device_id"], r["group_id"])
        prev, since, emitted = states.get(key, (None, None, False))
        if prev and t <= prev:
            raise ValueError(f"Row {line}: duplicate or reversed timestamp for this group")
        base = {k: r[k] for k in ("timestamp", "device_id", "group_id")}
        if prev and t - prev != timedelta(minutes=1):
            since, emitted = None, False
            events.append(dict(base, event_type="maintenance.notice", reason="observation gap"))
        healthy = r["sensor_ok"] and r["calibration_ok"]
        if not healthy:
            events.append(dict(base, event_type="maintenance.notice", reason="sensor or calibration invalid"))
        eligible = healthy and r["thermal_flag"] and r["behavior_flag"]
        if eligible:
            since = since or t
        else:
            since, emitted = None, False
        duration = int((t - since).total_seconds() / 60) if since else 0
        events.append(dict(r, event_type="system.telemetry", persistence_minutes=duration))
        if duration >= 45 and not emitted:
            heat = r["temperature_c"] > 30 and r["relative_humidity_pct"] > 70
            events.append(dict(base, event_type="anomaly.advisory", event_id=str(uuid.uuid4()),
                severity="INFO" if heat else "HIGH", persistence_minutes=duration,
                model_version=VERSION, artifact_hash=FINGERPRINT,
                environment={k: r[k] for k in ("temperature_c", "relative_humidity_pct")}))
            emitted = True
        states[key] = (t, since, emitted)
        normalized.append(r)
    if not normalized:
        raise ValueError("The replay contains no observations")
    digest = hashlib.sha256((FINGERPRINT + json.dumps(normalized, sort_keys=True)).encode()).hexdigest()
    with db:
        cursor = db.execute("INSERT OR IGNORE INTO runs(label,created,digest) VALUES(?,?,?)",
                            (label, stamp(datetime.now(timezone.utc)), digest))
        run = db.execute("SELECT id FROM runs WHERE digest=?", (digest,)).fetchone()[0]
        if cursor.rowcount:
            db.executemany("INSERT INTO events VALUES(?,?,?)", ((run, i, json.dumps(e)) for i,e in enumerate(events)))
    return run


def packet(db, run):
    label, created, digest = db.execute("SELECT label,created,digest FROM runs WHERE id=?", (run,)).fetchone()
    events = [json.loads(p) for p, in db.execute("SELECT payload FROM events WHERE run=? ORDER BY seq",(run,))]
    reviews = [dict(event_id=events[i]["event_id"], reviewed_at=t, disposition=d)
               for i,t,d in db.execute("SELECT seq,created,disposition FROM reviews WHERE run=? ORDER BY seq",(run,))]
    spans = {}
    for event in events:
        if event["event_type"] == "system.telemetry":
            key = (event["device_id"], event["group_id"])
            t = datetime.fromisoformat(event["timestamp"].replace("Z", "+00:00"))
            first, _, n = spans.get(key, (t,t,0))
            spans[key] = (first,t,n+1)
    coverage = []
    for (device,group),(first,last,n) in spans.items():
        expected = int((last-first).total_seconds()/60)+1
        coverage.append(dict(device_id=device,group_id=group,observed_minutes=n,expected_minutes=expected,
                             missing_minutes=expected-n,coverage_pct=round(100*n/expected,2)))
    return dict(scope="Historical replay / audit only", run=run, label=label, created=created,
                replay_sha256=digest, minute_coverage=coverage, events=events, reviews=reviews)


def review(db, run, seq, disposition):
    if disposition not in ("Reviewed", "Prioritized for follow-up"):
        raise ValueError("Unknown disposition")
    with db:
        result = db.execute("SELECT payload FROM events WHERE run=? AND seq=?", (run, seq)).fetchone()
        if not result or json.loads(result[0])["event_type"] != "anomaly.advisory":
            raise ValueError("Select an advisory first")
        db.execute("INSERT INTO reviews VALUES(?,?,?,?)", (run,seq,stamp(datetime.now(timezone.utc)),disposition))


def gui(db):
    import tkinter as tk
    from tkinter import ttk, filedialog, messagebox
    root = tk.Tk()
    root.title("PTADSP  |  Group surveillance bench")
    root.geometry("950x600")
    frame = ttk.Frame(root, padding=18)
    frame.pack(fill="both", expand=True)
    ttk.Label(frame,text="Group surveillance bench",font=("Segoe UI",21,"bold")).pack(anchor="w")
    ttk.Label(frame,text="PTADSP v12   /   Historical replay only   /   Group-level advisory review").pack(anchor="w",pady=(0,12))
    actions = ttk.Frame(frame)
    actions.pack(fill="x")
    scenario = ttk.Combobox(actions,values=SCENARIOS,state="readonly",width=23)
    scenario.current(1)
    scenario.pack(side="left")
    runbox = ttk.Combobox(frame,state="readonly")
    status = tk.StringVar(value="Choose a scenario and run it, or import a group observation CSV.")
    cols = ("time","device","group","event","status")
    tree = ttk.Treeview(frame,columns=cols,show="headings",selectmode="browse")
    for col,width in zip(cols,(155,120,125,150,200)):
        tree.heading(col,text=col.title())
        tree.column(col,width=width,minwidth=60)
    def run_id():
        if not runbox.get():
            raise ValueError("Run a replay first")
        return int(runbox.get().split("  |  ")[0])
    def show(*_):
        p = packet(db,run_id())
        tree.delete(*tree.get_children())
        reviewed = {r["event_id"]:r["disposition"] for r in p["reviews"]}
        count = faults = 0
        for i,e in enumerate(p["events"]):
            if e["event_type"] == "system.telemetry":
                continue
            if e["event_type"] == "anomaly.advisory":
                count += 1
                detail = e["severity"] + " / " + reviewed.get(e["event_id"],"Awaiting review")
            else:
                faults += 1
                detail = e["reason"]
            tree.insert("", "end", iid=str(i), values=(e["timestamp"],e["device_id"],e["group_id"],e["event_type"],detail))
        status.set(f'{len(p["events"])-count-faults} observations    |    {count} advisories    |    {faults} maintenance notices')
    def refresh(selected=None):
        rows = list(db.execute("SELECT id,label FROM runs ORDER BY id DESC"))
        runbox["values"] = [f"{i}  |  {label}" for i,label in rows]
        if rows:
            runbox.current(next((j for j,(i,_) in enumerate(rows) if i==selected),0))
            show()
    def import_csv():
        path = filedialog.askopenfilename(filetypes=[("Group observations","*.csv")])
        if path:
            with open(path,encoding="utf-8-sig",newline="") as f:
                reader = csv.DictReader(f)
                if sorted(reader.fieldnames or []) != sorted(FIELDS):
                    raise ValueError("CSV header must match sample.csv")
                refresh(replay(db,Path(path).name,reader))
    def export():
        p = packet(db,run_id())
        path = filedialog.asksaveasfilename(defaultextension=".json",initialfile=f"ptadsp-run-{p['run']}.json")
        if path:
            Path(path).write_text(json.dumps(p,indent=2),encoding="utf-8")
            status.set("Evidence packet saved to " + path)
    def mark(disposition):
        if not tree.selection():
            raise ValueError("Select an advisory row first")
        review(db,run_id(),int(tree.selection()[0]),disposition)
        show()
    def button(parent,label,action):
        def safe():
            try:
                action()
            except sqlite3.IntegrityError:
                messagebox.showinfo("Review recorded","This advisory already has a recorded disposition.")
            except (ValueError,OSError,csv.Error,sqlite3.Error) as exc:
                messagebox.showerror("Replay bench",str(exc))
        ttk.Button(parent,text=label,command=safe).pack(side="left",padx=4)
    button(actions,"Run scenario",lambda:refresh(replay(db,scenario.get(),fixture(scenario.get()))))
    button(actions,"Import CSV",import_csv)
    button(actions,"Export evidence JSON",export)
    ttk.Label(frame,text="Saved replays").pack(anchor="w",pady=(14,2))
    runbox.pack(fill="x")
    runbox.bind("<<ComboboxSelected>>",show)
    ttk.Label(frame,textvariable=status).pack(anchor="w",pady=10)
    tree.pack(fill="both",expand=True)
    buttons=ttk.Frame(frame)
    buttons.pack(anchor="w",pady=8)
    button(buttons,"Mark reviewed",lambda:mark("Reviewed"))
    button(buttons,"Prioritize follow-up",lambda:mark("Prioritized for follow-up"))
    refresh()
    root.mainloop()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo",choices=SCENARIOS,help="Replay a scenario and print its evidence JSON")
    parser.add_argument("--db",type=Path,default=Path(os.environ.get("LOCALAPPDATA",Path.home()))/"PTADSP-Bench"/"bench.sqlite")
    args = parser.parse_args()
    args.db.parent.mkdir(parents=True,exist_ok=True)
    connection = connect(args.db)
    try:
        if args.demo:
            print(json.dumps(packet(connection,replay(connection,args.demo,fixture(args.demo))),indent=2))
        else:
            gui(connection)
    finally:
        connection.close()
