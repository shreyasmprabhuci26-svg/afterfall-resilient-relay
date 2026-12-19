import { createFileRoute } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  Check,
  Crosshair,
  LockKeyhole,
  Maximize2,
  Minus,
  Plus,
  RadioTower,
  Send,
  ShieldCheck,
  Signal,
  TriangleAlert,
  WifiOff,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  CHANNELS,
  findRoute,
  REALITIES,
  SCENARIOS,
  type NodeId,
  type RouteResult,
  type ScenarioId,
} from "@/lib/network-simulation";

const MAP_WIDTH = 800;
const MAP_HEIGHT = 440;
const MIN_ZOOM = 0.72;
const MAX_ZOOM = 2.4;

type Camera = { x: number; y: number; scale: number };
type PointerPoint = { x: number; y: number };
type Gesture =
  | {
      kind: "pan";
      startX: number;
      startY: number;
      offsetX: number;
      offsetY: number;
    }
  | {
      kind: "pinch";
      distance: number;
      anchorX: number;
      anchorY: number;
      midpointX: number;
      midpointY: number;
      scale: number;
    };

type Transmission = {
  id: string;
  message: string;
  destination: NodeId;
  route: NodeId[];
  latency: number;
  bytes: number;
  timestamp: string;
};

const scenarioOrder: ScenarioId[] = [
  "baseline",
  "interference",
  "relay-loss",
  "sector-blackout",
];

const destinations = REALITIES.filter((reality) => reality.id !== "wakanda");

function realityLabel(id: NodeId): string {
  return REALITIES.find((reality) => reality.id === id)?.label ?? "UNKNOWN REALITY";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function mapPoint(clientX: number, clientY: number, rect: DOMRect): PointerPoint {
  return {
    x: ((clientX - rect.left) / rect.width) * MAP_WIDTH,
    y: ((clientY - rect.top) / rect.height) * MAP_HEIGHT,
  };
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "AFTERFALL | Wakanda Protocol — The Broken Signal" },
      {
        name: "description",
        content:
          "A resilient inter-reality communications prototype: secure emergency relays, network health and automatic failover for the Wakanda Protocol.",
      },
      { property: "og:title", content: "AFTERFALL | The Broken Signal" },
      {
        property: "og:description",
        content:
          "Restore secure communication between disconnected realities with an adaptive relay network.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>("interference");
  const [destination, setDestination] = useState<NodeId>("earth616");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [transmissions, setTransmissions] = useState<Transmission[]>([]);
  const [deliveryNotice, setDeliveryNotice] = useState("");
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, scale: 1 });
  const cameraRef = useRef(camera);
  const mapRef = useRef<HTMLDivElement>(null);
  const pointerPositions = useRef(new Map<number, PointerPoint>());
  const gestureRef = useRef<Gesture | null>(null);

  const scenario = SCENARIOS[scenarioId];
  const route = useMemo(
    () =>
      findRoute(
        "wakanda",
        destination,
        scenario.interruptedChannels,
        scenario.offlineNodes,
      ),
    [destination, scenario],
  );

  const liveChannelCount = CHANNELS.filter((channel) => {
    return (
      !scenario.interruptedChannels.includes(channel.id) &&
      !scenario.offlineNodes.includes(channel.from) &&
      !scenario.offlineNodes.includes(channel.to)
    );
  }).length;

  const updateCamera = useCallback((nextCamera: Camera) => {
    cameraRef.current = nextCamera;
    setCamera(nextCamera);
  }, []);

  useEffect(() => {
    const element = mapRef.current;
    if (!element) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const point = mapPoint(event.clientX, event.clientY, rect);
      const current = cameraRef.current;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
      const scale = clamp(current.scale * Math.exp(-delta * 0.0015), MIN_ZOOM, MAX_ZOOM);
      const ratio = scale / current.scale;

      updateCamera({
        scale,
        x: point.x - (point.x - current.x) * ratio,
        y: point.y - (point.y - current.y) * ratio,
      });
    };

    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [updateCamera]);

  function zoomAtCenter(factor: number) {
    const element = mapRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const point = mapPoint(rect.left + rect.width / 2, rect.top + rect.height / 2, rect);
    const current = cameraRef.current;
    const scale = clamp(current.scale * factor, MIN_ZOOM, MAX_ZOOM);
    const ratio = scale / current.scale;
    updateCamera({
      scale,
      x: point.x - (point.x - current.x) * ratio,
      y: point.y - (point.y - current.y) * ratio,
    });
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerPositions.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointerPositions.current.size === 1) {
      gestureRef.current = {
        kind: "pan",
        startX: event.clientX,
        startY: event.clientY,
        offsetX: cameraRef.current.x,
        offsetY: cameraRef.current.y,
      };
      return;
    }

    const points = Array.from(pointerPositions.current.values());
    const first = points[0];
    const second = points[1];
    const rect = mapRef.current?.getBoundingClientRect();
    if (!first || !second || !rect || rect.width === 0 || rect.height === 0) return;

    const midpointX = (first.x + second.x) / 2;
    const midpointY = (first.y + second.y) / 2;
    const midpoint = mapPoint(midpointX, midpointY, rect);
    const current = cameraRef.current;
    gestureRef.current = {
      kind: "pinch",
      distance: Math.hypot(first.x - second.x, first.y - second.y),
      anchorX: (midpoint.x - current.x) / current.scale,
      anchorY: (midpoint.y - current.y) / current.scale,
      midpointX,
      midpointY,
      scale: current.scale,
    };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointerPositions.current.has(event.pointerId)) return;
    pointerPositions.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const rect = mapRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    const gesture = gestureRef.current;
    if (gesture?.kind === "pan" && pointerPositions.current.size === 1) {
      updateCamera({
        ...cameraRef.current,
        x: gesture.offsetX + ((event.clientX - gesture.startX) / rect.width) * MAP_WIDTH,
        y: gesture.offsetY + ((event.clientY - gesture.startY) / rect.height) * MAP_HEIGHT,
      });
      return;
    }

    if (gesture?.kind !== "pinch" || pointerPositions.current.size < 2) return;
    const points = Array.from(pointerPositions.current.values());
    const first = points[0];
    const second = points[1];
    if (!first || !second) return;

    const distance = Math.hypot(first.x - second.x, first.y - second.y);
    const midpointX = (first.x + second.x) / 2;
    const midpointY = (first.y + second.y) / 2;
    const midpoint = mapPoint(midpointX, midpointY, rect);
    const scale = clamp(
      gesture.scale * (distance / Math.max(gesture.distance, 1)),
      MIN_ZOOM,
      MAX_ZOOM,
    );

    updateCamera({
      scale,
      x: midpoint.x - gesture.anchorX * scale,
      y: midpoint.y - gesture.anchorY * scale,
    });
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    pointerPositions.current.delete(event.pointerId);
    const remaining = Array.from(pointerPositions.current.values())[0];
    if (!remaining) {
      gestureRef.current = null;
      return;
    }

    gestureRef.current = {
      kind: "pan",
      startX: remaining.x,
      startY: remaining.y,
      offsetX: cameraRef.current.x,
      offsetY: cameraRef.current.y,
    };
  }

  function activateScenario(id: ScenarioId) {
    setScenarioId(id);
    setDeliveryNotice("");
  }

  function runNextDrill() {
    const currentIndex = scenarioOrder.indexOf(scenarioId);
    const nextIndex = (currentIndex + 1) % scenarioOrder.length;
    const nextScenario = scenarioOrder[nextIndex];
    if (nextScenario) activateScenario(nextScenario);
    document.getElementById("crisis-lab")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!route || message.trim().length === 0 || sending) return;
    setSending(true);
    setDeliveryNotice("Encrypting packet locally…");

    try {
      const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
        "encrypt",
        "decrypt",
      ]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encodedMessage = new TextEncoder().encode(message.trim());
      const encryptedPacket = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encodedMessage);
      const recoveredMessage = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        key,
        encryptedPacket,
      );
      const verified = new TextDecoder().decode(recoveredMessage) === message.trim();
      if (!verified) throw new Error("Packet integrity check failed");

      const timestamp = new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date());

      setTransmissions((current) => [
        {
          id: crypto.randomUUID(),
          message: message.trim(),
          destination,
          route: route.path,
          latency: route.latency,
          bytes: encryptedPacket.byteLength,
          timestamp,
        },
        ...current,
      ]);
      setDeliveryNotice(`Integrity verified · delivered to ${realityLabel(destination)}`);
      setMessage("");
    } catch {
      setDeliveryNotice("Encryption or integrity check failed. The packet was held at source.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="afterfall-app">
      <header className="topbar">
        <a className="wordmark" href="#overview" aria-label="AFTERFALL home">
          <span className="wordmark-name">AFTERFALL</span>
          <span className="wordmark-subtitle">OPERATION: DOOMSDAY</span>
        </a>

        <nav className="top-nav" aria-label="Main navigation">
          <a className="nav-link active" href="#overview">COMMAND</a>
          <a className="nav-link" href="#mesh">SIGNAL MESH</a>
          <a className="nav-link" href="#secure-relay">SECURE RELAY</a>
          <a className="nav-link" href="#crisis-lab">ADAPTATION LAB</a>
        </nav>

        <div className="topbar-actions">
          <div className="operator-state"><span className="status-dot" /> SIMULATION ONLINE</div>
          <button className="drill-button" onClick={runNextDrill} type="button">
            <RadioTower size={15} aria-hidden="true" />
            <span>RUN CRISIS DRILL</span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="app-main" id="overview">
        <section className="mission-intro" aria-labelledby="page-title">
          <div className="intro-copy">
            <div className="eyebrow"><span className="eyebrow-rule" /> TRACK 03 <span>/</span> WAKANDA PROTOCOL</div>
            <h1 id="page-title">THE BROKEN <span>SIGNAL</span></h1>
            <p className="intro-description">
              When worlds go dark, every message matters. Reconnect the multiverse through a
              secure, self-healing relay.
            </p>
            <div className={`incident-banner ${scenarioId === "baseline" ? "is-nominal" : "is-alert"}`}>
              {scenarioId === "baseline" ? (
                <ShieldCheck size={17} aria-hidden="true" />
              ) : (
                <TriangleAlert size={17} aria-hidden="true" />
              )}
              <span className="incident-label">{scenario.shortLabel}</span>
              <span className="incident-divider" />
              <span className="incident-copy">{scenario.description}</span>
            </div>
          </div>

          <div className="intro-mark" aria-hidden="true">
            <div className="mark-ring mark-ring-outer" />
            <div className="mark-ring mark-ring-inner" />
            <div className="mark-core"><Signal size={22} /></div>
            <span className="mark-cross mark-cross-x" />
            <span className="mark-cross mark-cross-y" />
            <span className="mark-caption">SIGNAL ORIGIN<br />WAKANDA / EARTH-616</span>
          </div>
        </section>

        <section className="stats-row" aria-label="Network summary">
          <div className="stat-card">
            <div className="stat-topline"><span>NETWORK INTEGRITY</span><Activity size={14} aria-hidden="true" /></div>
            <div className="stat-value">{scenario.health.toFixed(1)}<small>%</small></div>
            <div className="stat-foot"><span className="mini-bar"><i style={{ width: `${scenario.health}%` }} /></span><span>{scenarioId === "baseline" ? "OPTIMAL" : "DEGRADED / RECOVERING"}</span></div>
          </div>
          <div className="stat-card">
            <div className="stat-topline"><span>REALITIES IN MESH</span><Crosshair size={14} aria-hidden="true" /></div>
            <div className="stat-value">{REALITIES.length - scenario.offlineNodes.length}<small> / {REALITIES.length}</small></div>
            <div className="stat-foot"><span className="stat-live-dot" />{liveChannelCount} ACTIVE CHANNELS</div>
          </div>
          <div className="stat-card stat-card-route">
            <div className="stat-topline"><span>ROUTE TO {realityLabel(destination)}</span><Signal size={14} aria-hidden="true" /></div>
            <div className="stat-value">{route ? route.latency : "—"}<small>{route ? " ms" : ""}</small></div>
            <div className="stat-foot">{route ? `${route.path.length - 1} RELAY HOPS · ${route.channelIds.length} LINKS` : "NO SAFE PATH AVAILABLE"}</div>
          </div>
          <div className="stat-card stat-card-protection">
            <div className="stat-topline"><span>PACKET SECURITY</span><LockKeyhole size={14} aria-hidden="true" /></div>
            <div className="stat-value stat-secure">AES-GCM<small>256</small></div>
            <div className="stat-foot"><span className="stat-live-dot" />AUTHENTICATED ENCRYPTION</div>
          </div>
        </section>

        <section className="command-grid" aria-label="Communications command center">
          <section className="panel mesh-panel" id="mesh" aria-labelledby="mesh-title">
            <div className="panel-header">
              <div>
                <div className="panel-kicker">01 / REALITY CONNECTIVITY</div>
                <h2 id="mesh-title">Inter-reality mesh</h2>
              </div>
              <div className="panel-header-status"><span className="pulse-dot" /> LIVE SIMULATION</div>
            </div>

            <div
              className="network-viewport"
              ref={mapRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onLostPointerCapture={handlePointerEnd}
              role="region"
              aria-label="Zoomable multiverse relay map"
            >
              <svg className="network-svg" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} aria-label="Six realities connected by nine relay channels" role="img">
                <defs>
                  <pattern id="map-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path d="M 40 0 L 0 0 0 40" className="map-grid-line" fill="none" />
                    <circle cx="0" cy="0" r="1" className="map-grid-dot" />
                  </pattern>
                  <radialGradient id="map-vignette">
                    <stop offset="52%" className="vignette-center" />
                    <stop offset="100%" className="vignette-edge" />
                  </radialGradient>
                </defs>
                <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#map-grid)" />
                <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#map-vignette)" />
                <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}>
                  {CHANNELS.map((channel) => {
                    const from = REALITIES.find((reality) => reality.id === channel.from);
                    const to = REALITIES.find((reality) => reality.id === channel.to);
                    if (!from || !to) return null;
                    const interrupted = scenario.interruptedChannels.includes(channel.id);
                    const offline = scenario.offlineNodes.includes(channel.from) || scenario.offlineNodes.includes(channel.to);
                    const onRoute = route?.channelIds.includes(channel.id) ?? false;
                    return (
                      <g key={channel.id}>
                        <line
                          className={`mesh-link${onRoute ? " on-route" : ""}${interrupted || offline ? " is-interrupted" : ""}`}
                          x1={from.x}
                          y1={from.y}
                          x2={to.x}
                          y2={to.y}
                        />
                        <text className="link-latency" x={(from.x + to.x) / 2} y={(from.y + to.y) / 2 - 7}>
                          {interrupted || offline ? "LOST" : `${channel.latency}ms`}
                        </text>
                      </g>
                    );
                  })}

                  {REALITIES.map((reality) => {
                    const offline = scenario.offlineNodes.includes(reality.id);
                    const onRoute = route?.path.includes(reality.id) ?? false;
                    const isOrigin = reality.id === "wakanda";
                    const isTarget = reality.id === destination;
                    return (
                      <g
                        key={reality.id}
                        className={`mesh-node${offline ? " is-offline" : ""}${onRoute ? " on-route" : ""}${isOrigin ? " is-origin" : ""}${isTarget ? " is-target" : ""}`}
                        transform={`translate(${reality.x} ${reality.y})`}
                        aria-label={`${reality.label}, ${offline ? "offline" : onRoute ? "on current route" : "connected"}`}
                      >
                        <circle className="node-halo" r="40" />
                        <circle className="node-ring" r="27" />
                        <circle className="node-core" r="4" />
                        <text className="node-label" y="58" textAnchor="middle">{reality.label}</text>
                        <text className="node-detail" y="74" textAnchor="middle">{reality.detail}</text>
                        {offline ? <text className="node-alert" y="-42" textAnchor="middle">SIGNAL LOST</text> : null}
                      </g>
                    );
                  })}
                </g>
              </svg>

              <div className="map-readout map-readout-top"><span>SECTOR 03</span><span>6 NODES / 9 LINKS</span></div>
              <div className="map-readout map-readout-bottom">DRAG TO PAN <span>·</span> SCROLL OR PINCH TO ZOOM</div>
              <div className="map-zoom-controls" aria-label="Map zoom controls">
                <button type="button" onClick={() => zoomAtCenter(1.2)} aria-label="Zoom in"><Plus size={14} /></button>
                <button type="button" onClick={() => zoomAtCenter(1 / 1.2)} aria-label="Zoom out"><Minus size={14} /></button>
                <button type="button" onClick={() => updateCamera({ x: 0, y: 0, scale: 1 })} aria-label="Reset map view"><Maximize2 size={13} /></button>
              </div>
            </div>

            <div className="map-legend">
              <span><i className="legend-dot origin" /> WAKANDA ORIGIN</span>
              <span><i className="legend-dot route" /> ACTIVE ROUTE</span>
              <span><i className="legend-dot offline" /> SIGNAL LOST</span>
              {route ? <span className="route-summary">{route.path.map(realityLabel).join("  →  ")}</span> : <span className="route-summary route-summary-lost">ROUTE UNAVAILABLE</span>}
            </div>
          </section>

          <aside className="panel relay-panel" id="secure-relay" aria-labelledby="relay-title">
            <div className="panel-header relay-heading">
              <div>
                <div className="panel-kicker">02 / EMERGENCY TRANSMISSION</div>
                <h2 id="relay-title">Secure relay</h2>
              </div>
              <div className="encryption-chip"><LockKeyhole size={12} /> AES-GCM 256</div>
            </div>

            <div className="relay-source"><span className="source-icon"><RadioTower size={16} /></span><span><small>TRANSMITTING FROM</small><strong>WAKANDA · PRIMARY RELAY</strong></span><i className="source-pulse" /></div>

            <form className="relay-form" onSubmit={handleSubmit}>
              <fieldset className="destination-fieldset">
                <legend>DESTINATION REALITY</legend>
                <div className="destination-options">
                  {destinations.map((reality) => {
                    const offline = scenario.offlineNodes.includes(reality.id);
                    return (
                      <button
                        aria-pressed={destination === reality.id}
                        className={`destination-button${destination === reality.id ? " selected" : ""}${offline ? " unavailable" : ""}`}
                        key={reality.id}
                        onClick={() => {
                          setDestination(reality.id);
                          setDeliveryNotice("");
                        }}
                        type="button"
                      >
                        <span className="destination-dot" />
                        <span>{reality.label}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <label className="message-label" htmlFor="emergency-message">EMERGENCY MESSAGE</label>
              <textarea
                id="emergency-message"
                className="message-input"
                maxLength={280}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Type a message for the surviving realities…"
                value={message}
              />
              <div className="message-meta"><span>END-TO-END ENCRYPTED IN THIS DEMO</span><span>{message.length} / 280</span></div>

              <div className={`route-preview${route ? "" : " is-blocked"}`}>
                {route ? <ShieldCheck size={15} aria-hidden="true" /> : <WifiOff size={15} aria-hidden="true" />}
                <span>{route ? `${route.path.length - 1} HOP FAILOVER READY` : "NO LIVE ROUTE TO THIS REALITY"}</span>
                {route ? <span className="route-latency">~{route.latency} MS</span> : null}
              </div>

              <button className="transmit-button" disabled={!route || message.trim().length === 0 || sending} type="submit">
                <span>{sending ? "VERIFYING PACKET…" : "ENCRYPT + TRANSMIT"}</span>
                <Send size={15} aria-hidden="true" />
              </button>
              <div className="simulation-note"><span className="simulation-note-mark">i</span> Demo only — packet is encrypted, verified and routed in this browser; no external network is contacted.</div>
              <div className="delivery-notice" aria-live="polite">{deliveryNotice}</div>
            </form>

            <div className="recent-transmissions">
              <div className="recent-header"><span>TRANSMISSION LOG</span><span>{transmissions.length.toString().padStart(2, "0")} PACKETS</span></div>
              {transmissions.length === 0 ? (
                <div className="empty-transmissions"><span className="empty-signal"><Signal size={15} /></span><span>Awaiting first secure transmission</span></div>
              ) : (
                <div className="transmission-list">
                  {transmissions.slice(0, 3).map((transmission) => (
                    <article className="transmission-item" key={transmission.id}>
                      <div className="transmission-status"><Check size={11} /> DELIVERED <time>{transmission.timestamp}</time></div>
                      <p>{transmission.message}</p>
                      <div className="transmission-route">WAKANDA <ArrowUpRight size={11} /> {realityLabel(transmission.destination)} <span>· {transmission.latency} ms · {transmission.bytes} B</span></div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </section>

        <section className="lower-grid">
          <section className="panel crisis-panel" id="crisis-lab" aria-labelledby="crisis-title">
            <div className="panel-header">
              <div>
                <div className="panel-kicker">03 / RESILIENCE UNDER PRESSURE</div>
                <h2 id="crisis-title">Adaptation lab</h2>
              </div>
              <span className="drill-badge"><Activity size={13} /> PRACTICE SCENARIOS</span>
            </div>
            <p className="crisis-description">Break a path. Watch the network detect it and route around the failure. These drills are simulations, not the organiser’s surprise reveal.</p>
            <div className="scenario-grid">
              {scenarioOrder.map((id, index) => {
                const item = SCENARIOS[id];
                const active = scenarioId === id;
                return (
                  <button
                    aria-pressed={active}
                    className={`scenario-card${active ? " active" : ""}`}
                    key={id}
                    onClick={() => activateScenario(id)}
                    type="button"
                  >
                    <span className="scenario-number">0{index + 1} <span>{active ? "ACTIVE" : "DRILL"}</span></span>
                    <strong>{item.label}</strong>
                    <small>{item.description}</small>
                    <span className="scenario-action">{active ? "SCENARIO ACTIVE" : "RUN SCENARIO"}<ArrowUpRight size={13} /></span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="panel objective-panel" aria-labelledby="objectives-title">
            <div className="panel-header">
              <div>
                <div className="panel-kicker">MISSION ACCEPTANCE</div>
                <h2 id="objectives-title">Protocol objectives</h2>
              </div>
              <span className="track-label">WAKANDA / 03</span>
            </div>
            <div className="objective-list">
              <ObjectiveRow number="01" title="Connect isolated realities" detail={`${REALITIES.length - scenario.offlineNodes.length} endpoints in mesh`} status="ready" />
              <ObjectiveRow number="02" title="Deliver emergency messages" detail={transmissions.length === 0 ? "Secure relay ready to test" : `${transmissions.length} verified packet${transmissions.length === 1 ? "" : "s"} delivered`} status={transmissions.length > 0 ? "complete" : route ? "ready" : "blocked"} />
              <ObjectiveRow number="03" title="Protect information in transit" detail="AES-GCM 256 · authentication tag verified" status="complete" />
              <ObjectiveRow number="04" title="Detect channel failures" detail={scenarioId === "baseline" ? "Continuous link-health monitoring" : scenario.shortLabel} status={scenarioId === "baseline" ? "ready" : "alert"} />
              <ObjectiveRow number="05" title="Hold connectivity under stress" detail={route ? `Failover path · ${route.path.length - 1} hops` : "Target currently unreachable"} status={route ? "ready" : "blocked"} />
            </div>
            <div className="objective-footnote"><ShieldCheck size={14} /> FUNCTIONAL PROOF OF CONCEPT · SIMULATED MULTIVERSE NETWORK</div>
          </section>
        </section>

        <footer className="app-footer">
          <span>AFTERFALL <i>×</i> WAKANDA PROTOCOL</span>
          <span>EXPLORE. INNOVATE. ADAPT. SAVE THE MULTIVERSE.</span>
          <a href="#overview">BACK TO COMMAND <ArrowUpRight size={12} /></a>
        </footer>
      </main>
    </div>
  );
}

function ObjectiveRow({
  number,
  title,
  detail,
  status,
}: {
  number: string;
  title: string;
  detail: string;
  status: "ready" | "complete" | "alert" | "blocked";
}) {
  const statusLabel = {
    ready: "READY",
    complete: "VERIFIED",
    alert: "DETECTED",
    blocked: "OFFLINE",
  }[status];

  return (
    <div className={`objective-row status-${status}`}>
      <span className="objective-number">{number}</span>
      <div className="objective-copy"><strong>{title}</strong><small>{detail}</small></div>
      <span className="objective-status"><i />{statusLabel}</span>
    </div>
  );
}