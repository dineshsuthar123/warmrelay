import { useState } from "react";
import { Minus, Plus, LocateFixed, Warehouse, Building2 } from "lucide-react";
import type { Board } from "../../packages/contracts";
import { type Task, active } from "./ui";

function Streets() {
  const roads = [
    "M-20 62 L160 136 Q215 158 253 132 L377 30 L395 -20",
    "M-10 302 L177 222 Q210 204 256 225 L425 312 L520 322 L760 276",
    "M96 -15 L159 137 L202 215 L299 441",
    "M18 405 L142 321 L271 285 L392 245 L576 122 L697 60",
    "M-30 175 L177 174 Q279 172 354 212 L563 256 L760 195",
    "M225 -22 L275 82 L318 137 L429 248 L543 433",
    "M536 -26 L577 123 Q600 209 565 286 L544 348 L586 440",
    "M-10 365 L164 381 L378 372 L514 357 L746 359",
    "M-40 9 L44 45 L71 114 L62 229 L106 281 L167 441",
    "M320 428 L384 334 L407 246 L407 138 L431 66 L538 37 L709 96",
  ];
  return (
    <svg
      className="streets"
      viewBox="0 0 700 420"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id="grid"
          width="116"
          height="78"
          patternTransform="rotate(-24)"
          patternUnits="userSpaceOnUse"
        >
          <rect width="116" height="78" fill="#efe9dc" />
          <path
            stroke="#fffdf6"
            strokeWidth="4"
            fill="none"
            d="M0 0H116V78H0ZM44 0V78M84 0V78M0 36H84M84 51H116M22 36V78"
          />
          <path
            stroke="#e9e1d2"
            strokeWidth="2"
            d="M11 10H36M55 49H72M92 14V45M7 55V68"
          />
        </pattern>
        <pattern
          id="blocks"
          width="96"
          height="76"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(21)"
        >
          <rect width="96" height="76" fill="#eee8dc" />
          <path
            stroke="#fffdf7"
            strokeWidth="4"
            fill="none"
            d="M0 0H96V76H0ZM36 0V76M69 28V76M0 28H96M36 51H96"
          />
        </pattern>
        <g id="tree">
          <ellipse cx="1" cy="2" rx="6" ry="5" fill="#b8c4a0" />
          <circle cx="-1" cy="-1" r="5.5" fill="#9fb58a" />
          <circle cx="-2" cy="-2" r="3.8" fill="#b5c99d" />
        </g>
        <g id="grove">
          {[
            [0, 0],
            [8, -6],
            [15, 4],
            [24, -3],
            [9, 9],
          ].map(([x, y], i) => (
            <use key={i} href="#tree" x={x} y={y} />
          ))}
        </g>
      </defs>
      <rect width="700" height="420" fill="url(#grid)" />
      <path
        d="M0 0H370L258 142L160 136L0 64ZM0 304L177 222L254 226L425 312L540 400V420H0ZM536 0H700V350L550 356L589 179Z"
        fill="url(#blocks)"
      />
      <g fill="#d5dfbf" stroke="#c6d6b0" strokeWidth="1.5">
        <path d="M0 48L69 75L61 165L0 155ZM195 0L237 0L266 66L226 95ZM237 319L307 298L335 381L268 397ZM597 130L700 76V175L632 202ZM360 69L410 62L389 161L355 172L319 139ZM43 376L127 332L139 370ZM0 188H40L26 235H0ZM583 396L660 358L700 368V420H595Z" />
        <ellipse cx="316" cy="224" rx="35" ry="32" />
      </g>
      <path
        d="M475 -50C438 44 541 60 493 139S418 216 479 307S480 390 456 464"
        stroke="#a8d3db"
        strokeWidth="37"
        fill="none"
      />
      <path
        d="M475 -50C438 44 541 60 493 139S418 216 479 307S480 390 456 464"
        stroke="#c4e1e6"
        strokeWidth="30"
        fill="none"
      />
      {[12, 8].map((w, i) => (
        <g
          key={w}
          fill="none"
          stroke={i ? "#fffdf8" : "#e3dccd"}
          strokeWidth={w}
          strokeLinejoin="round"
        >
          {roads.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      ))}
      <circle
        cx="316"
        cy="224"
        r="39"
        stroke="#fffcf3"
        strokeWidth="8"
        fill="none"
      />
      {[
        [28, 101],
        [12, 137],
        [222, 28],
        [341, 125],
        [369, 90],
        [655, 139],
        [605, 155],
        [282, 346],
        [292, 327],
        [628, 398],
        [14, 211],
        [88, 360],
        [306, 231],
        [547, 66],
        [420, 320],
        [591, 296],
        [39, 302],
        [395, 182],
        [187, 293],
      ].map(([x, y], i) => (
        <use key={i} href="#grove" x={x} y={y} />
      ))}
      <g fill="#997f64" opacity=".8" transform="translate(304 204)">
        <path
          d="M0 27h4V9H2V6H6V3H20V6H24V9H22V27H26V30H0ZM9 27V18a4 4 0 0 1 8 0v9Z"
          fillRule="evenodd"
        />
        <path stroke="#fff" d="M5 10H21" />
      </g>
    </svg>
  );
}
export function Schematic({
  b,
  t,
  choose,
}: {
  b: Board;
  t?: Task;
  choose: (id: string) => void;
}) {
  const [zoom, set] = useState(1);
  const nodes = b.locations.filter(
    (x) =>
      b.lots.some((l) => l.collectionPointId === x.id) ||
      b.needs.some((n) => n.receivingSiteId === x.id),
  );
  const points = nodes.map((x) => {
    const hub = x.kind === "COLLECTION";
    const subset = nodes
        .filter((y) => y.kind === x.kind)
        .sort((a, c) => a.id.localeCompare(c.id)),
      index = subset.indexOf(x);
    return {
      ...x,
      hub,
      x: hub ? (index % 2 ? 20 : 27) : index % 2 ? 82 : 76,
      y: ((index + 0.65) / (subset.length + 0.3)) * 100,
    };
  });
  const links = b.missions
    .filter(active)
    .map((m) => ({
      id: m.id,
      a: b.lots.find((l) => l.id === m.lotId)?.collectionPointId,
      c: b.needs.find((n) => n.id === m.currentNeedId)?.receivingSiteId,
    }));
  if (t && !t.m) links.push({ id: t.id, a: t.from.id, c: t.to.id });
  return (
    <div className="schematic">
      <div className="scene" style={{ transform: "scale(" + zoom + ")" }}>
        <Streets />
        <svg
          className="lines"
          viewBox="0 0 700 420"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {links.map(({ id, a, c }) => {
            const p = points.find((x) => x.id === a),
              r = points.find((x) => x.id === c);
            if (!p || !r) return null;
            const d =
              "M" +
              p.x * 7 +
              " " +
              p.y * 4.2 +
              " C" +
              (p.x * 7 + 115) +
              " " +
              (p.y * 4.2 - 72) +
              " " +
              (r.x * 7 - 100) +
              " " +
              (r.y * 4.2 + 44) +
              " " +
              r.x * 7 +
              " " +
              r.y * 4.2;
            return (
              <g key={id} fill="none" strokeLinecap="round">
                <path d={d} stroke="#fffdf9" strokeWidth="8" />
                <path
                  d={d}
                  stroke={id === t?.id ? "#ad4525" : "#28664b"}
                  strokeWidth="4"
                  strokeDasharray={id === t?.id && !t.m ? "7 9" : undefined}
                />
              </g>
            );
          })}
        </svg>
        {points.map((p) => {
          const selected = p.id === t?.to.id || p.id === t?.from.id;
          return (
            <button
              key={p.id}
              className={
                "pin " + (p.hub ? "hub " : "") + (selected ? "chosen" : "")
              }
              style={{ left: p.x + "%", top: p.y + "%" }}
              onClick={() => choose(p.id)}
              title={p.name}
            >
              <span>{p.hub ? <Warehouse /> : <Building2 />}</span>
              <b>{p.name.replace(" Collection Point", " Point")}</b>
            </button>
          );
        })}
      </div>
      <div className="zoom">
        <button
          aria-label="Zoom in"
          disabled={zoom >= 1.4}
          onClick={() => set((z) => z + 0.2)}
        >
          <Plus />
        </button>
        <button
          aria-label="Zoom out"
          disabled={zoom <= 1}
          onClick={() => set((z) => z - 0.2)}
        >
          <Minus />
        </button>
        <button aria-label="Reset view" onClick={() => set(1)}>
          <LocateFixed />
        </button>
      </div>
      <span className="maplabel">Schematic — not navigation</span>
    </div>
  );
}
