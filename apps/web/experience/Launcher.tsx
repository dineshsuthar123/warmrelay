import { useState, useEffect, useRef } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import type { Board } from "../../../packages/contracts";
import { contains, matches, short, stages, type Task } from "../presentation";
import { showName } from "../board";
import { StableList } from "../ui";

type Choice = { id: string; title: string; run: () => void; extra?: string };
export function Launcher({
  b,
  go,
  all,
  choose,
  editor,
}: {
  b: Board;
  go: (p: string) => void;
  all: Task[];
  choose: (t: Task) => void;
  editor: (k: "need" | "stock") => void;
}) {
  const [term, search] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const { role } = b.session,
    coord = role === "coordinator",
    vol = role === "volunteer",
    whole = coord || role === "public";
  const choices: Choice[] = [];
  function option(
    title: string,
    id: string,
    extra?: string,
    run = () => go(id),
  ) {
    if (contains(term, title, extra, id))
      choices.push({ title, id, run, extra });
  }
  if (coord)
    option("Record stock", "add-stock", "Inspected blankets", () =>
      editor("stock"),
    );
  if (coord || role === "receiving")
    option("Record need", "add-need", "Request blankets", () => editor("need"));
  option("Activity", "activity", "Recent changes");
  option("Live handoffs", "handoffs", "Custody and history");
  if (coord) option("Exceptions", "exceptions", "Review incident statements");
  if (whole) option("Inventory", "inventory", "Available lots and corrections");
  if (!vol) option("Needs", "needs", "Requests and windows");
  if (whole) option("Schematic", "map", "All drive locations");
  option(
    "Drive overview",
    "board",
    vol ? "My pickup" : "Return to the blanket",
  );
  for (const i of b.incidents ?? [])
    if (coord)
      option(
        "Review incident #" + short(i.id),
        "incident/" + i.id,
        i.status + " · " + i.actor,
      );
  if (whole)
    for (const place of b.locations)
      option(
        place.name,
        "location/" + place.id,
        place.kind === "COLLECTION" ? "Collection depot" : "Receiving place",
      );
  if (!vol)
    for (const n of b.needs)
      option(
        "Need · " + showName(b, n.receivingSiteId),
        "need/" + n.id,
        n.targetQty + " blankets requested",
      );
  if (whole)
    for (const l of b.lots)
      option(
        "Lot #" + short(l.id),
        "lot/" + l.id,
        showName(b, l.collectionPointId) +
          " · " +
          l.availableQty +
          " available",
      );
  for (const t of all) {
    const title =
      t.q + " blankets · " + (t.m ? stages[t.m.state] : "Possible match");
    const extra =
      t.from.name +
      " → " +
      t.to.name +
      (t.m ? " · " + t.m.volunteerName + " · #" + short(t.id) : "");
    if (
      matches(term, t) ||
      contains(term, title, extra, t.m ? "mission" : "match")
    )
      choices.push({
        id: "task/" + t.id,
        title,
        extra,
        run: () => (t.m ? go("mission/" + t.id) : choose(t)),
      });
  }
  return (
    <div className="stack launcher">
      <label className="search">
        <Search />
        <input
          ref={input}
          type="search"
          aria-label="Search this drive"
          placeholder="Search a place, bundle or action"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {!choices.length && (
        <p role="status">No results. Try a place name or reference.</p>
      )}
      <StableList
        key={term}
        items={choices}
        render={(c) => (
          <button
            key={c.id}
            className="row spread"
            aria-label={
              c.id.startsWith("task/") ? c.title + " · " + c.extra : c.title
            }
            onClick={c.run}
          >
            <span>
              {c.title}
              <small>{c.extra}</small>
            </span>
            <ArrowUpRight />
          </button>
        )}
      />
    </div>
  );
}
