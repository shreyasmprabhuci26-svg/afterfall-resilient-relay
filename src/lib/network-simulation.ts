export const REALITIES = [
  { id: "wakanda", label: "WAKANDA", detail: "PRIMARY RELAY", x: 112, y: 220 },
  { id: "earth616", label: "EARTH-616", detail: "CORE REALITY", x: 342, y: 112 },
  { id: "kamar-taj", label: "KAMAR-TAJ", detail: "SANCTUARY NODE", x: 354, y: 332 },
  { id: "asgard", label: "ASGARD", detail: "NORTH SECTOR", x: 570, y: 105 },
  { id: "nova-prime", label: "NOVA PRIME", detail: "OUTER SECTOR", x: 690, y: 240 },
  { id: "knowhere", label: "KNOWHERE", detail: "EDGE RELAY", x: 580, y: 360 },
] as const;

export type NodeId = (typeof REALITIES)[number]["id"];

type Channel = {
  id: string;
  from: NodeId;
  to: NodeId;
  latency: number;
};

export const CHANNELS = [
  { id: "wakanda-earth", from: "wakanda", to: "earth616", latency: 22 },
  { id: "wakanda-kamar", from: "wakanda", to: "kamar-taj", latency: 41 },
  { id: "earth-kamar", from: "earth616", to: "kamar-taj", latency: 18 },
  { id: "earth-asgard", from: "earth616", to: "asgard", latency: 47 },
  { id: "kamar-asgard", from: "kamar-taj", to: "asgard", latency: 36 },
  { id: "asgard-nova", from: "asgard", to: "nova-prime", latency: 39 },
  { id: "asgard-knowhere", from: "asgard", to: "knowhere", latency: 28 },
  { id: "nova-knowhere", from: "nova-prime", to: "knowhere", latency: 24 },
  { id: "earth-nova", from: "earth616", to: "nova-prime", latency: 52 },
] as const satisfies readonly Channel[];

export const SCENARIOS = {
  baseline: {
    label: "Field baseline",
    shortLabel: "NOMINAL",
    description: "All authenticated relays are responding.",
    health: 98.6,
    interruptedChannels: [],
    offlineNodes: [],
  },
  interference: {
    label: "Hostile jamming",
    shortLabel: "JAMMING DETECTED",
    description: "Unknown interference is suppressing the shortest path.",
    health: 82.4,
    interruptedChannels: ["wakanda-earth", "earth-nova"],
    offlineNodes: [],
  },
  "relay-loss": {
    label: "Relay loss",
    shortLabel: "RELAY OFFLINE",
    description: "Kamar-Taj is unreachable. Alternate routes stay available.",
    health: 68.2,
    interruptedChannels: [],
    offlineNodes: ["kamar-taj"],
  },
  "sector-blackout": {
    label: "Sector blackout",
    shortLabel: "SECTOR BLACKOUT",
    description: "Nova Prime has dropped out of the mesh.",
    health: 54.7,
    interruptedChannels: [],
    offlineNodes: ["nova-prime"],
  },
} as const;

export type ScenarioId = keyof typeof SCENARIOS;

export type RouteResult = {
  path: NodeId[];
  channelIds: string[];
  latency: number;
};

export function findRoute(
  source: NodeId,
  target: NodeId,
  interruptedChannels: readonly string[] = [],
  offlineNodes: readonly NodeId[] = [],
): RouteResult | null {
  if (offlineNodes.includes(source) || offlineNodes.includes(target)) return null;
  if (source === target) return { path: [source], channelIds: [], latency: 0 };

  const remaining = new Set<NodeId>(REALITIES.map((reality) => reality.id));
  const distances = new Map<NodeId, number>([[source, 0]]);
  const previous = new Map<NodeId, { from: NodeId; channelId: string }>();

  while (remaining.size > 0) {
    let current: NodeId | null = null;
    let lowestDistance = Number.POSITIVE_INFINITY;

    for (const candidate of remaining) {
      const distance = distances.get(candidate);
      if (distance !== undefined && distance < lowestDistance) {
        current = candidate;
        lowestDistance = distance;
      }
    }

    if (current === null) break;
    if (current === target) break;
    remaining.delete(current);

    for (const channel of CHANNELS) {
      if (interruptedChannels.includes(channel.id)) continue;

      const next = channel.from === current ? channel.to : channel.to === current ? channel.from : null;
      if (next === null || !remaining.has(next) || offlineNodes.includes(next)) continue;

      const nextDistance = lowestDistance + channel.latency;
      const knownDistance = distances.get(next);
      if (knownDistance === undefined || nextDistance < knownDistance) {
        distances.set(next, nextDistance);
        previous.set(next, { from: current, channelId: channel.id });
      }
    }
  }

  const latency = distances.get(target);
  if (latency === undefined) return null;

  const path: NodeId[] = [target];
  const channelIds: string[] = [];
  let cursor = target;

  while (cursor !== source) {
    const step = previous.get(cursor);
    if (!step) return null;
    channelIds.push(step.channelId);
    cursor = step.from;
    path.push(cursor);
  }

  return { path: path.reverse(), channelIds: channelIds.reverse(), latency };
}