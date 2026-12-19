import type { SceneModel, Slot } from "./model";
// Project onto the two unlabelled poster views. Coordinates are in thousandths
// of the artboard. The HTML labels and interaction handlers are shared.
function Trace({ s, portrait }: { s: SceneModel; portrait: boolean }) {
  type Point = [number, number];
  const points: Record<Slot, Point> = portrait
    ? {
        Site0: [274, 445],
        Site1: [548, 453],
        Site2: [792, 543],
        Depot0: [265, 599],
        Depot1: [667, 670],
        Bundle: [500, 505],
        Knot: [575, 542],
      }
    : {
        Site0: [490, 417],
        Site1: [688, 435],
        Site2: [860, 549],
        Depot0: [478, 613],
        Depot1: [766, 707],
        Bundle: [625, 508],
        Knot: [680, 542],
      };
  const [x, y] = points.Bundle;
  const from = s.from && points[s.from],
    accepted = s.accepted && points[s.accepted],
    proposed = s.proposed && points[s.proposed];
  const locked = s.state === "DELIVERED",
    waiting = s.queued || s.uncertain || s.pending;
  const destination = ([a, b]: Point) =>
    "M" +
    x +
    " " +
    y +
    " Q" +
    (a + x) / 2 +
    " " +
    (y - 40) +
    " " +
    a +
    " " +
    (b + (!locked ? 18 : 0));
  const focus = s.highlight || s.focus;
  return (
    <svg
      className={"embroidery " + (portrait ? "portrait" : "wide")}
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      fill="none"
      stroke="#ffae63"
      strokeWidth={4}
      strokeLinecap="round"
    >
      {focus && (
        <ellipse
          cx={points[focus][0]}
          cy={points[focus][1]}
          rx="40"
          ry="45"
          stroke="#fff1cd"
          strokeDasharray="7 8"
        />
      )}
      {from && accepted && (
        <>
          <path
            d={
              "M" +
              from.join(" ") +
              " Q" +
              x +
              " " +
              (y + 70) +
              " " +
              x +
              " " +
              y
            }
            strokeDasharray={waiting ? "6 9" : undefined}
          />
          <path
            d={destination(accepted)}
            strokeWidth={s.highlight === s.accepted ? 7 : 4}
            opacity={s.state === "suggestion" ? 0.55 : 1}
          />
          {!locked && (
            <path
              d={
                "M" +
                accepted[0] +
                " " +
                (accepted[1] + 18) +
                "c24 -5 10 -20 1 -14"
              }
            />
          )}
          {proposed && (
            <path
              d={destination(proposed)}
              stroke="#badfe3"
              strokeDasharray="8 8"
              strokeWidth={s.highlight === s.proposed ? 7 : 4}
            />
          )}
          {locked && (
            <circle cx={accepted[0]} cy={accepted[1]} r="11" fill="#fff4ce" />
          )}
          <g
            transform={"translate(" + x + " " + y + ") rotate(-7)"}
            strokeWidth={2}
          >
            {[-1, -10, -19].map((d) => (
              <rect
                key={d}
                x="-23"
                y={d}
                width="46"
                height="10"
                rx="5"
                fill="#e6ccb3"
                stroke="#6c4130"
              />
            ))}
            <path d="M-8 -19v28M8 -19v28" stroke="#ae4627" strokeWidth={5} />
            {waiting && (
              <rect
                x="-29"
                y="-26"
                width="58"
                height="42"
                rx="8"
                strokeDasharray="4 4"
              />
            )}
          </g>
          {s.inspect != null && (
            <circle
              cx={from[0] + (accepted[0] - from[0]) * s.inspect}
              cy={from[1] + (accepted[1] - from[1]) * s.inspect}
              r={8}
              fill="#fff"
            />
          )}
        </>
      )}
    </svg>
  );
}
export function Still({ scene }: { scene: SceneModel }) {
  return (
    <>
      <Trace s={scene} portrait={false} />
      <Trace s={scene} portrait />
    </>
  );
}
