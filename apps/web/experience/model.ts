// Only slot identifiers and visual facts enter the renderer. No board, names or credentials.
export type Slot =
  "Site0" | "Site1" | "Site2" | "Depot0" | "Depot1" | "Bundle" | "Knot";
export type SceneModel = {
  slots: Slot[];
  focus?: Slot;
  highlight?: Slot;
  from?: Slot;
  accepted?: Slot;
  proposed?: Slot;
  state:
    | "idle"
    | "suggestion"
    | "RESERVED"
    | "IN_TRANSIT"
    | "DELIVERY_REPORTED"
    | "DELIVERED"
    | "RETURNED"
    | "CANCELLED"
    | "EXPIRED";
  queued: boolean;
  uncertain: boolean;
  pending: boolean;
  receiptTarget?: boolean;
  finalStitch: number; // rising edge only on server receipt, ignore initial value
  inspect?: number; // 0..1 history cursor, undefined at present
};
export type Clock = {
  time: number;
  cut?: number;
  pulse: number;
  angle: number;
  wake?: () => void;
  pointer?: { x: number; y: number };
};
export type SceneProps = {
  scene: SceneModel;
  clock: Clock;
  intro: boolean;
  paused: boolean;
  blocked: boolean;
  quality: "rich" | "balanced";
  onReady: () => void;
  onFailure: (reason: string) => void;
  onMetrics: (m: Record<string, number | string>) => void;
  onAnchor: (key: string, x: number, y: number, visible: boolean) => void;
  onChoose: (key: string) => void;
};
