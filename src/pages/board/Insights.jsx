import { COLUMNS, Dot } from "../../ui/parts";
import Flow from "./Flow";

function weeklyActivity(cards) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const weeks = [];
    for (let i = 7; i >= 0; i--) {
        const start = new Date(today); start.setDate(start.getDate() - i * 7 - 6);
        const end = new Date(today); end.setDate(end.getDate() - i * 7);
        weeks.push({ start, end, count: 0 });
    }
    cards.forEach(c => {
        if (!c.created_at) return;
        const d = new Date(c.created_at);
        const w = weeks.find(w => d >= w.start && d <= new Date(w.end.getTime() + 86399999));
        if (w) w.count++;
    });
    return weeks;
}
const day = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export default function Insights({ cards, statMap, responseRate, loading }) {
    const total = cards.length;
    const maxStatus = Math.max(1, ...Object.values(statMap));
    const weeks = weeklyActivity(cards);
    const maxWeek = Math.max(1, ...weeks.map(w => w.count));
    const kpis = [
        ["Applications", total, "All statuses"],
        ["Response rate", `${responseRate}%`, "At interview or offer"],
        ["Interviews", statMap.interview, "At this stage now"],
        ["Offers", statMap.offer, "At this stage now"],
    ];
    return (
        <div className="page">
            <div className="page-head"><div><h1>Insights</h1><p>How your search is going so far.</p></div></div>
            <dl className="panel kpis">
                {kpis.map(([label, value, note]) => <div key={label} className="kpi"><dt>{label}</dt><dd>{loading ? "–" : value}</dd><p>{note}</p></div>)}
            </dl>
            <section className="panel chart">
                <h2>Where your applications went</h2>
                {loading ? <div style={{ height: 256 }} /> : <Flow cards={cards} />}
            </section>
            <div className="chart-grid">
                <section className="panel chart">
                    <h2>Applications by status</h2>
                    <div className="bars">
                        {COLUMNS.map(({ id, label }) => (
                            <div key={id} className="bar-row" tabIndex={0}>
                                <span className="row"><Dot status={id} />{label}</span>
                                <div className="track">{statMap[id] > 0 && <div className="fill" style={{ "--c": `var(--${id})`, width: `${(statMap[id] / maxStatus) * 100}%` }} />}</div>
                                <b className="num">{statMap[id]}</b>
                                <span className="tip">{statMap[id]} of {total} ({total ? Math.round((statMap[id] / total) * 100) : 0}%)</span>
                            </div>
                        ))}
                    </div>
                </section>
                <section className="panel chart">
                    <h2>Added per week <span className="faint" style={{ fontWeight: 400 }}>last 8 weeks</span></h2>
                    <div className="weeks">
                        {weeks.map((w, i) => {
                            const height = Math.round((w.count / maxWeek) * 112);
                            return (
                                <div key={i} className="week" tabIndex={0}>
                                    {w.count > 0 && <><span className="val num">{w.count}</span><i style={{ height: Math.max(height, 3) }} /></>}
                                    <span className="when">{day(w.start)}</span>
                                    <span className="tip" style={{ bottom: height + 54 }}>{day(w.start)} to {day(w.end)}: {w.count} added</span>
                                </div>
                            );
                        })}
                    </div>
                </section>
            </div>
        </div>
    );
}
