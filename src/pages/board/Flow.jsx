import { useLayoutEffect, useRef, useState } from "react";

const HEIGHT = 230, GAP = 18, NODE = 9;
const plural = (n) => `${n} application${n === 1 ? "" : "s"}`;

/* Where applications went after applying: straight to an outcome, or through an interview first */
export function flowOf(cards) {
    const sent = cards.filter(c => c.status !== "saved");
    const viaInterview = (c) => c.status === "interview" || (["offer", "rejected"].includes(c.status) && c.status_history?.some(h => h.status === "interview"));
    const interviewed = sent.filter(viaInterview), direct = sent.filter(c => !viaInterview(c));
    const n = (list, status) => list.filter(c => c.status === status).length;
    return {
        total: sent.length,
        interviewed: interviewed.length,
        ends: [
            { id: "offer", label: "Offer", via: n(interviewed, "offer"), direct: n(direct, "offer") },
            { id: "interview", label: "Interviewing", via: n(interviewed, "interview"), direct: 0 },
            { id: "rejected", label: "Rejected", via: n(interviewed, "rejected"), direct: n(direct, "rejected") },
            { id: "applied", label: "No answer yet", via: 0, direct: n(direct, "applied") },
        ].filter(e => e.via + e.direct > 0),
    };
}

export default function Flow({ cards }) {
    const box = useRef(null);
    const [width, setWidth] = useState(0);
    const [hover, setHover] = useState(null);
    useLayoutEffect(() => {
        const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
        watch.observe(box.current);
        return () => watch.disconnect();
    }, []);

    const { total, interviewed, ends } = flowOf(cards);
    const summary = `${plural(total)} sent. ${ends.map(e => `${e.label}: ${e.via + e.direct}`).join(". ")}.`;
    const unit = total ? (HEIGHT - GAP * Math.max(ends.length - 1, 1)) / total : 0;
    const endX = Math.max(width - 128, 120), midX = endX * 0.5;

    const bands = [];
    let y = 0, leftY = interviewed * unit, midY = 0;
    const nodes = ends.map(e => {
        const node = { ...e, y, count: e.via + e.direct };
        let into = y;
        if (e.via) { bands.push({ key: `v-${e.id}`, color: e.id, x0: midX + NODE, x1: endX, y0: midY, y1: into, h: e.via * unit, text: `${plural(e.via)}: interview, then ${e.label.toLowerCase()}` }); midY += e.via * unit; into += e.via * unit; }
        if (e.direct) { bands.push({ key: `d-${e.id}`, color: e.id, x0: NODE, x1: endX, y0: leftY, y1: into, h: e.direct * unit, text: `${plural(e.direct)}: ${e.label.toLowerCase()}${e.id === "applied" ? "" : ", no interview"}` }); leftY += e.direct * unit; }
        y += node.count * unit + GAP;
        return node;
    });
    if (interviewed) bands.unshift({ key: "mid", color: "interview", x0: NODE, x1: midX, y0: 0, y1: 0, h: interviewed * unit, text: `${plural(interviewed)} reached an interview` });
    const path = ({ x0, x1, y0, y1, h }) => {
        const m = (x0 + x1) / 2;
        return `M${x0},${y0}C${m},${y0} ${m},${y1} ${x1},${y1}V${y1 + h}C${m},${y1 + h} ${m},${y0 + h} ${x0},${y0 + h}Z`;
    };

    return (
        <div ref={box} className="flow-box">
            {total === 0 ? <p className="muted">Once you've applied somewhere, you'll see here what came of it.</p> : <>
                <p className="flow-note num" aria-hidden="true">{hover || `${plural(total)} sent`}</p>
                {width > 0 && (
                    <svg className="flow" width={width} height={HEIGHT} role="img" aria-label={summary}>
                        {bands.map(b => <path key={b.key} d={path(b)} style={{ "--c": `var(--${b.color})` }} onPointerEnter={() => setHover(b.text)} onPointerLeave={() => setHover(null)} />)}
                        <rect width={NODE} height={total * unit} rx="3" style={{ fill: "var(--accent)" }} />
                        {interviewed > 0 && <>
                            <rect x={midX} width={NODE} height={Math.max(interviewed * unit, 2)} rx="3" style={{ fill: "var(--interview)" }} />
                            <text x={midX - 7} y={Math.max(interviewed * unit / 2, 8)} textAnchor="end" dy=".35em">Interview <tspan>{interviewed}</tspan></text>
                        </>}
                        {nodes.map(n => (
                            <g key={n.id}>
                                <rect x={endX} y={n.y} width={NODE} height={Math.max(n.count * unit, 2)} rx="3" style={{ fill: `var(--${n.id})` }} />
                                <text x={endX + NODE + 8} y={n.y + n.count * unit / 2} dy=".35em">{n.label} <tspan>{n.count}</tspan></text>
                            </g>
                        ))}
                    </svg>
                )}
            </>}
        </div>
    );
}
