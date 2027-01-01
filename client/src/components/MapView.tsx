// ----------------------------------------------------------------------------------
//  Name:    MapView.tsx
//  Author:  Mark Casey
//
//  Purpose: The map of the registry: the schemas around the registry, their versions, and the change
//           requests of the version that is open. Can be dragged, zoomed and used with the arrow keys.
//           What is chosen is explained beside it, with what can be done next.
//
//  Exported API:
//   • MapView()                    → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { Maximize, Minus, Plus } from 'lucide-react';
import { MapDetails, type MapActions } from './MapDetails';
import { useMapData, useSent } from '../hooks/use-map';
import type { Places } from '../lib/places';
import type { CatalogFile } from '../lib/registry';
import { buildMap, layoutMap, TONE_TEXT, versionSteps, type MapNode, type Placed, type Tone } from '../lib/schema-map';
import { count } from '../lib/text';
import type { Workspace } from '../lib/workspace';

// ── Constants ──────────────────────────────────────────────
const SIZE: Record<MapNode['kind'], number> = { registry: 46, type: 40, version: 27, group: 27, request: 8 };
const PAD = 70;                        // around the nodes, for their labels
const ID_ROOM = 95;                    // beyond a request, for its number
const ZOOM = { min: 0.25, max: 2.5 };
const TONES: Tone[] = ['done', 'released', 'ready', 'open', 'old'];

// ── Shapes ─────────────────────────────────────────────────
const hexagon = (r: number) => Array.from({ length: 6 }, (_, i) => `${(r * Math.cos(Math.PI / 3 * i)).toFixed(1)},${(r * Math.sin(Math.PI / 3 * i)).toFixed(1)}`).join(' ');

// A title in lines that fit under its node.
function linesOf(title: string): string[] {

  const out = [''];

  for (const word of title.split(' ')) {

    const line = `${out.at(-1)} ${word}`.trim();
    line.length > 16 && out.at(-1) ? out.push(word) : out.splice(-1, 1, line);

  }

  return out.length > 3 ? [...out.slice(0, 2), `${out[2]}…`] : out;

}

// The sign in a request, so that its state does not depend on colour.
function Sign({ tone }: { tone: Tone }) {

  return tone === 'done' ? <path className="sign" d="M-3.4 0.2 L-1 2.8 L3.6 -2.6" /> : tone === 'old' ? <path className="sign" d="M-2.6 -2.6 L2.6 2.6 M2.6 -2.6 L-2.6 2.6" /> : tone === 'ready' ? <circle className="sign dot" r="2.6" /> : null;

}

function Shape({ node }: { node: MapNode }) {

  const r = SIZE[node.kind];
  return node.kind === 'registry' ? <><circle className="halo" r={r + 10} /><circle className="shape" r={r} /></>
    : node.kind === 'request' ? <><circle className="hit" r={12} /><circle className="shape" r={r} /><Sign tone={node.tone} /></>
      : <><polygon className="halo" points={hexagon(r + 6)} /><polygon className="shape" points={hexagon(r)} /></>;

}

function Label({ p }: { p: Placed }) {

  const { node, angle } = p, r = SIZE[node.kind];

  if (node.kind === 'request') {

    // Along the line from the middle, and never upside down.
    const left = Math.cos(angle) < 0;
    return <text className="map-id" transform={`rotate(${(angle * 180 / Math.PI + (left ? 180 : 0)).toFixed(2)})`} x={left ? -r - 7 : r + 7} dy="0.34em" textAnchor={left ? 'end' : 'start'}>{node.label}</text>;

  }

  const inside = node.kind !== 'type', lines = inside ? [] : linesOf(node.label);
  return (
    <>
      {inside && <text className="map-in" dy="0.34em" textAnchor="middle">{node.label}</text>}
      {!inside && <text className="map-in big" dy="0.34em" textAnchor="middle">{node.children.filter((c) => c.kind === 'version').length || '–'}</text>}
      <text className="map-name" textAnchor="middle" y={r + 18}>{lines.map((l, i) => <tspan key={i} x="0" dy={i ? '1.25em' : 0}>{l}</tspan>)}<tspan className="map-note" x="0" dy={lines.length ? '1.25em' : 0}>{node.note}</tspan></text>
      {inside && node.requests > 0 && <g transform={`translate(${r - 4} ${-r + 3})`} className="map-count"><circle r="11" /><text dy="0.34em" textAnchor="middle">{node.requests}</text></g>}
      {node.warn && <g transform={`translate(${-r + 4} ${-r + 3})`} className="map-warn"><circle r="9" /><text dy="0.34em" textAnchor="middle">!</text></g>}
    </>
  );

}

const spoken = (n: MapNode) => [n.label, n.note, n.kind === 'request' && TONE_TEXT[n.tone], n.kind !== 'request' && n.requests > 0 && count(n.requests, 'change request'), n.warn && 'its file is missing'].filter(Boolean).join(', ');

// ── View ───────────────────────────────────────────────────
export function MapView({ ws, file, places, missing, pending, active, actions }: {
  ws: Workspace | null; file: CatalogFile; places: Places; missing: Set<string>; pending: Record<string, { version: string }[]>; active: boolean; actions: MapActions;
}) {

  const { types, error } = useMapData(ws, file, places, active);
  const [open, setOpen] = useState('');                       // the version whose requests are shown
  const [chosen, setChosen] = useState('registry');
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });     // what is moved, and how far zoomed
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [legend, setLegend] = useState(() => window.innerWidth > 1000);      // there is no room for it on a small screen
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const placed = useMemo(() => (types ? layoutMap(buildMap(types, open, missing, Object.fromEntries(Object.entries(pending).map(([id, c]) => [id, c.length])))) : []), [types, open, missing, pending]);
  const current = placed.find((p) => p.node.id === chosen) ?? placed[0];
  const entry = current?.node.kind === 'version' ? current.node.entry : undefined;
  const sent = useSent(ws, file.root, entry?.source_path ? file.root + entry.source_path : '');

  useEffect(() => {

    const el = box.current!, ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();

  }, []);

  const fit = useCallback(() => {

    if (!placed.length || !size.w || !size.h) {

      return;

    }

    const reach = (p: Placed) => (p.node.kind === 'request' ? ID_ROOM - PAD : 0);
    const xs = placed.map((p) => p.x + Math.cos(p.angle) * reach(p)), ys = placed.map((p) => p.y + Math.sin(p.angle) * reach(p)), left = Math.min(...xs) - PAD, top = Math.min(...ys) - PAD, w = Math.max(...xs) + PAD - left, h = Math.max(...ys) + PAD - top;
    const k = Math.min(1.25, size.w / w, size.h / h);
    setView({ k, x: size.w / 2 - (left + w / 2) * k, y: size.h / 2 - (top + h / 2) * k });

  }, [placed, size]);

  useEffect(fit, [fit]);

  // Zooms around a point of the window, or around the middle.
  const zoom = useCallback((by: number, at?: { x: number; y: number }) => setView((v) => {

    const k = Math.min(ZOOM.max, Math.max(ZOOM.min, v.k * by)), x = at?.x ?? size.w / 2, y = at?.y ?? size.h / 2;
    return { k, x: x - (x - v.x) * k / v.k, y: y - (y - v.y) * k / v.k };

  }), [size]);

  // React listens to the wheel in a way that cannot stop the page from scrolling.
  useEffect(() => {

    const el = svg.current!;

    const wheel = (e: WheelEvent) => {

      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * 0.0015), { x: e.clientX - r.left, y: e.clientY - r.top });

    };

    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);

  }, [zoom]);

  const choose = (n: MapNode, toggle = true) => {

    setChosen(n.id);

    if (toggle && (n.kind === 'version' || n.kind === 'group') && n.requests) {

      setOpen(open === n.id && chosen === n.id ? '' : n.id);

    }

  };

  const focusOn = (p: Placed | undefined) => {

    if (p) {

      setChosen(p.node.id); svg.current?.querySelector<SVGGElement>(`[data-id="${CSS.escape(p.node.id)}"]`)?.focus();

    }

  };

  // Up and down go around a ring, left and right to the schema or the versions.
  const keys = (e: KeyboardEvent, p: Placed) => {

    const ring = placed.filter((x) => x.parent === p.parent), at = ring.indexOf(p);
    const go: Record<string, () => void> = {
      ArrowDown: () => focusOn(ring[(at + 1) % ring.length]), ArrowUp: () => focusOn(ring[(at - 1 + ring.length) % ring.length]), ArrowLeft: () => focusOn(p.parent),
      ArrowRight: () => (p.node.requests && p.node.kind !== 'type' && open !== p.node.id ? choose(p.node) : focusOn(placed.find((x) => x.parent === p))),
      Enter: () => choose(p.node), ' ': () => choose(p.node),
    };

    if (go[e.key]) {

      e.preventDefault(); go[e.key]();

    }

  };

  const move = (e: PointerEvent) => {

    const from = drag.current;

    if (from) {

      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      drag.current = { x: e.clientX, y: e.clientY };
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));

    }

  };

  // The line from the registry to what is chosen.
  const path = new Set<string>();

  for (let p = current; p; p = p.parent!) {

    path.add(p.node.id);

  }

  return (
    <div className="map-page">
      <div className="map-box" ref={box} style={{ '--small': Math.min(1.7, Math.max(1, 0.95 / view.k)) } as CSSProperties}>
        <svg ref={svg} className="map" role="tree" aria-label="Map of the registry" onPointerDown={(e) => {

          if (!(e.target as Element).closest('.map-node')) {

            drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId);

          }

        }} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            <g aria-hidden="true">
              {placed.map((p) => p.parent && (
                <g key={p.node.id} className={`map-line t-${p.node.tone} ${path.has(p.node.id) ? 'on' : ''}`}>
                  <line x1={p.parent.x} y1={p.parent.y} x2={p.x} y2={p.y} />
                  {p.node.moving && <line className="flow" pathLength={1} x1={p.x} y1={p.y} x2={p.parent.x} y2={p.parent.y} />}
                </g>
              ))}
            </g>
            {placed.map((p) => (
              <g key={p.node.id} data-id={p.node.id} className={`map-node k-${p.node.kind} t-${p.node.tone} ${p === current ? 'sel' : ''}`} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}
                role="treeitem" aria-level={{ registry: 1, type: 2, version: 3, group: 3, request: 4 }[p.node.kind]} aria-selected={p === current} aria-expanded={p.node.kind !== 'request' && p.node.requests > 0 ? p.node.children.length > 0 : undefined}
                aria-label={spoken(p.node)} tabIndex={p === current ? 0 : -1} onClick={() => choose(p.node)} onKeyDown={(e) => keys(e, p)}>
                <title>{spoken(p.node)}</title>
                <Shape node={p.node} /><Label p={p} />
              </g>
            ))}
          </g>
        </svg>
        {!types && <p className="map-wait hint">Reading the schemas and change requests…</p>}
        {error && <div className="err-text map-error" role="alert">The change requests are not complete here. {error}</div>}
        <div className="map-zoom" role="group" aria-label="Zoom">
          <button className="icon" title="Zoom in" aria-label="Zoom in" onClick={() => zoom(1.25)}><Plus size={15} /></button>
          <button className="icon" title="Zoom out" aria-label="Zoom out" onClick={() => zoom(0.8)}><Minus size={15} /></button>
          <button className="icon" title="Show everything" aria-label="Show everything" onClick={fit}><Maximize size={15} /></button>
        </div>
        <details className="map-legend" open={legend} onToggle={(e) => setLegend(e.currentTarget.open)}><summary>What the signs mean</summary><ul>
          {TONES.map((t) => <li key={t}><svg width="18" height="18" viewBox="-9 -9 18 18" aria-hidden="true" className={`map-node t-${t}`}>{t === 'released' ? <polygon className="shape" points={hexagon(7)} /> : <><circle className="shape" r="7" /><Sign tone={t} /></>}</svg>{t === 'done' ? 'In the schema, or latest' : t === 'open' ? 'Not decided, or not released' : t === 'old' ? 'Closed or deprecated' : TONE_TEXT[t]}</li>)}
          <li><span className="map-moving" aria-hidden="true" />Moving dot: still to do</li>
        </ul></details>
      </div>
      {current && <MapDetails node={current.node} isOpen={open === current.node.id} root={placed[0].node} steps={current.node.kind === 'version' ? versionSteps(current.node, sent, (pending[current.node.of!.type.id] ?? []).filter((c) => c.version === current.node.version).length) : []}
        actions={actions} onToggle={() => choose(current.node)} onChoose={(n) => focusOn(placed.find((p) => p.node === n))} />}
    </div>
  );

}
